import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { z } from 'zod'
import { command, validate } from '../src/domain/editor.ts'
import {
  ancestry,
  branchName,
  packet,
  checkPacket,
} from '../src/repo/protocol.ts'
import { propose } from '../src/history/merge.ts'

const secret = () => randomBytes(32).toString('hex')
const hash = (value) => createHash('sha256').update(value).digest('hex')
const uid = z.uuid(),
  text = (n) => z.string().trim().min(1).max(n)
const revision = z.strictObject({
  id: uid,
  projectId: uid,
  parents: z.array(uid).max(2),
  label: text(240),
  author: text(80),
  createdAt: z.iso.datetime(),
  batch: z.array(command).max(16),
  snapshot: z.record(z.string(), z.unknown()),
  cherryPickedFrom: uid.optional(),
  patch: z.unknown().optional(),
  pushedBy: uid.optional(),
})
function requireThat(ok, message, status = 409) {
  if (!ok) throw Object.assign(Error(message), { status })
}
const find = (r, name) => r.refs.find((b) => b.name === name)
const index = (r) => new Map(r.revisions.map((v) => [v.id, v]))
function resetReviews(r, branch) {
  for (const pr of r.requests)
    if (pr.status === 'open' && (pr.source === branch || pr.target === branch))
      pr.approvals = []
}
function push(r, me, q) {
  const name = branchName.parse(q.branch),
    ref = find(r, name)
  requireThat(me.role !== 'reviewer', 'Reviewers cannot push.', 403)
  requireThat(
    !ref || name !== 'main' || !r.protected,
    'Main is protected. Push a separate branch and open a pull request.',
  )
  requireThat(
    (ref?.head ?? null) === q.expected,
    'Remote head changed. Refresh and pull first.',
  )
  requireThat(
    ref || !r.refs.some((x) => x.name.toLowerCase() === name.toLowerCase()),
    'Branch names must be unique ignoring case.',
  )
  requireThat(
    r.refs.length || (name === 'main' && me.role === 'owner'),
    'Publish main first.',
  )
  const incoming = z.array(revision).max(5000).parse(q.revisions)
  const known = index(r)
  const fresh = ancestry(incoming, uid.parse(q.head), new Set(known.keys()))
  requireThat(
    fresh.length === incoming.length,
    'Push only new reachable revisions.',
  )
  for (const rev of fresh) {
    requireThat(
      rev.projectId === r.projectId && rev.snapshot.id === r.projectId,
      'Different project.',
    )
    requireThat(
      rev.parents.length || !known.size,
      'Unrelated revision history.',
    )
    validate(rev.snapshot, r.assets)
    if (rev.patch)
      rev.patch = { tracks: rev.snapshot.tracks, clips: rev.snapshot.clips }
    rev.pushedBy = me.id
    known.set(rev.id, rev)
    r.revisions.push(rev)
  }
  if (ref) {
    requireThat(
      ancestry(r.revisions, q.head).some((x) => x.id === ref.head),
      'Push would overwrite remote work. Pull into a new branch and merge locally.',
    )
    ref.head = q.head
  } else r.refs.push({ name, head: q.head })
  resetReviews(r, name)
}
function review(r, me, q) {
  const owner = me.role === 'owner'
  if (q.action === 'open') {
    const a = find(r, q.source),
      b = find(r, q.target)
    requireThat(
      me.role !== 'reviewer' && a && b && a.head !== b.head,
      'Select two different published branches.',
    )
    requireThat(
      !ancestry(r.revisions, b.head).some((x) => x.id === a.head),
      'Already merged.',
    )
    requireThat(
      !r.requests.some(
        (p) =>
          p.status === 'open' && p.source === a.name && p.target === b.name,
      ),
      'A request is already open.',
    )
    r.requests.unshift({
      id: r.requests.length + 1,
      title: text(140).parse(q.title),
      source: a.name,
      target: b.name,
      author: me.id,
      comments: [],
      approvals: [],
      status: 'open',
    })
    return
  }
  const pr = r.requests.find((p) => p.id === q.number)
  requireThat(pr && pr.status === 'open', 'Request is no longer open.')
  const a = find(r, pr.source),
    b = find(r, pr.target)
  if (q.action === 'comment') {
    pr.comments.push({
      by: me.id,
      text: text(2000).parse(q.text),
      at: new Date().toISOString(),
    })
    return
  }
  if (q.action === 'close') {
    requireThat(
      owner || pr.author === me.id,
      'Only owner or author can close.',
      403,
    )
    pr.status = 'closed'
    pr.tip = a.head
    pr.base = b.head
    return
  }
  requireThat(
    q.tip === a.head && q.base === b.head,
    'Branches changed. Refresh and review again.',
  )
  if (q.action === 'approve') {
    requireThat(
      pr.author !== me.id,
      'Authors cannot approve their own requests.',
      403,
    )
    if (!pr.approvals.includes(me.id)) pr.approvals.push(me.id)
    return
  }
  requireThat(
    owner && q.action === 'merge',
    'Only the owner can merge requests.',
    403,
  )
  if (r.protected && b.name === 'main')
    requireThat(
      pr.approvals.length,
      'Protected main needs another collaborator’s approval.',
    )
  const choices = z
    .record(z.string(), z.enum(['ours', 'theirs']))
    .parse(q.choices)
  const graph = index(r),
    out = propose(
      r.revisions,
      graph.get(b.head),
      graph.get(a.head),
      'merge',
      r.assets,
      choices,
    )
  requireThat(!out.error, out.error)
  const rev = {
    id: randomUUID(),
    projectId: r.projectId,
    parents: [b.head, a.head],
    author: me.name,
    pushedBy: me.id,
    createdAt: new Date().toISOString(),
    label: 'Merge #' + pr.id + ' · ' + pr.title,
    batch: [],
    snapshot: out.snapshot,
    patch: { tracks: out.snapshot.tracks, clips: out.snapshot.clips },
  }
  pr.status = 'merged'
  pr.tip = a.head
  pr.base = b.head
  pr.result = rev.id
  r.revisions.push(rev)
  b.head = rev.id
  resetReviews(r, b.name)
}
export function repositoryApi(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(
    'PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS repos(id TEXT PRIMARY KEY, state TEXT NOT NULL); CREATE TABLE IF NOT EXISTS media(repo TEXT,id TEXT,bytes BLOB,PRIMARY KEY(repo,id))',
  )
  function handle(q, token, bytes) {
    if (q.action === 'create') {
      const id = randomUUID(),
        key = secret()
      const me = {
        id: randomUUID(),
        name: text(40).parse(q.name),
        role: 'owner',
      }
      const state = {
        id,
        name: text(80).parse(q.repo),
        projectId: uid.parse(q.projectId),
        members: [me],
        keys: { [hash(key)]: me.id },
        invites: [],
        refs: [],
        assets: [],
        revisions: [],
        requests: [],
        protected: true,
      }
      db.prepare('INSERT INTO repos VALUES(?,?)').run(id, JSON.stringify(state))
      return { id, token: key, name: state.name }
    }
    const row = db
      .prepare('SELECT state FROM repos WHERE id=?')
      .get(uid.parse(q.id))
    requireThat(row, 'Repository unavailable.', 404)
    const r = JSON.parse(row.state)
    const save = () =>
      db
        .prepare('UPDATE repos SET state=? WHERE id=?')
        .run(JSON.stringify(r), r.id)
    if (q.action === 'join') {
      const inv = r.invites.find(
        (i) =>
          i.hash === hash(text(100).parse(q.code)) && i.expires > Date.now(),
      )
      requireThat(inv, 'Invitation expired or already used.', 403)
      const name = text(40).parse(q.name)
      requireThat(
        !r.members.some((m) => m.name.toLowerCase() === name.toLowerCase()),
        'Choose a different collaborator name.',
      )
      const key = secret(),
        id = randomUUID()
      r.invites = r.invites.filter((i) => i !== inv)
      r.keys[hash(key)] = id
      r.members.push({ id, role: inv.role, name })
      save()
      return { id: r.id, token: key, name: r.name }
    }
    const me = r.members.find((m) => m.id === r.keys[hash(token)])
    requireThat(me, 'Access revoked or missing.', 403)
    const owner = me.role === 'owner'
    const view = () => {
      const { keys, invites, ...data } = r
      return { ...data, me }
    }
    switch (q.action) {
      case 'state':
        return view()
      case 'invite': {
        requireThat(
          owner && r.refs.length,
          'Publish main before inviting collaborators.',
          403,
        )
        const code = secret(),
          role = z.enum(['editor', 'reviewer']).parse(q.role)
        r.invites = r.invites.filter((i) => i.expires > Date.now())
        r.invites.push({
          hash: hash(code),
          role,
          expires: Date.now() + 86400000,
        })
        save()
        return { code: r.id + '.' + code }
      }
      case 'revoke':
        requireThat(
          owner && r.members.some((m) => m.id === q.member && m.id !== me.id),
          'Cannot remove member.',
          403,
        )
        r.members = r.members.filter((m) => m.id !== q.member)
        for (const k of Object.keys(r.keys))
          if (r.keys[k] === q.member) delete r.keys[k]
        for (const pr of r.requests)
          pr.approvals = pr.approvals.filter((id) => id !== q.member)
        break
      case 'protect':
        requireThat(owner, 'Only owners can change protection.', 403)
        r.protected = z.boolean().parse(q.enabled)
        break
      case 'download': {
        const result = db
          .prepare('SELECT bytes FROM media WHERE repo=? AND id=?')
          .get(r.id, uid.parse(q.asset))
        requireThat(result, 'Missing media.', 404)
        return result.bytes
      }
      case 'upload': {
        requireThat(me.role !== 'reviewer', 'Reviewers cannot upload.', 403)
        const n = bytes.readUInt32BE()
        requireThat(n < 131072, 'Metadata too large.', 413)
        const p = packet.parse(JSON.parse(bytes.subarray(4, 4 + n).toString()))
        checkPacket(p, bytes.length - n - 4)
        requireThat(
          !r.assets.some((a) => a.id === p.asset.id),
          'Asset already uploaded. Refresh.',
        )
        requireThat(
          r.assets.reduce((n, a) => n + a.bytes, 0) + p.asset.bytes <= 2 ** 31,
          'Repository media limit reached.',
        )
        db.prepare('INSERT INTO media VALUES(?,?,?)').run(
          r.id,
          p.asset.id,
          bytes,
        )
        r.assets.push(p.asset)
        break
      }
      case 'push':
        push(r, me, q)
        break
      case 'open':
      case 'comment':
      case 'close':
      case 'approve':
      case 'merge':
        review(r, me, q)
        break
      default:
        throw Error('Invalid operation')
    }
    save()
    return view()
  }
  async function api(req, res) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      requireThat(
        req.method === 'POST' &&
          req.headers['x-lcut'] === '1' &&
          (!req.headers.origin ||
            new URL(req.headers.origin).host === req.headers.host),
        'Same-origin requests only.',
        403,
      )
      const upload = req.headers['content-type'] === 'application/octet-stream'
      const parts = []
      let length = 0
      for await (const chunk of req) {
        length += chunk.length
        requireThat(
          length <= (upload ? 106 : 24) * 1024 * 1024,
          'Request too large.',
          413,
        )
        parts.push(chunk)
      }
      const bytes = Buffer.concat(parts)
      const q = upload
        ? { action: 'upload', id: req.headers['x-repo'] }
        : JSON.parse(bytes.toString())
      db.exec('BEGIN IMMEDIATE')
      let result
      try {
        result = handle(q, req.headers.authorization || '', bytes)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
      if (result instanceof Uint8Array) {
        res.setHeader('Content-Type', 'application/octet-stream')
        res.end(result)
      } else {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(result))
      }
    } catch (e) {
      res.statusCode = e.status || 400
      res.end(
        JSON.stringify({
          error:
            e instanceof z.ZodError
              ? 'Invalid request fields.'
              : e.message.slice(0, 300),
        }),
      )
    }
  }
  api.close = () => db.close()
  return api
}
