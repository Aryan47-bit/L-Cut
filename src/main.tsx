import {createRoot} from 'react-dom/client'
import {Probe} from './media/probe'
import './app/style.css'
createRoot(document.getElementById('root')!).render(<>
<header><strong>L Cut</strong> Untitled sequence</header>
<main><aside>Media<p>No source files</p></aside><section>Program<canvas width={1280} height={720}/></section><aside>Inspector<Probe/></aside></main>
<article>Timeline<p>Empty sequence</p></article>
<footer>1280 × 720 · 30 fps</footer></>)
