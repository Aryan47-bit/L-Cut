import {defineConfig} from '@playwright/test'
export default defineConfig({testDir:'e2e',use:{channel:'chrome',baseURL:'http://127.0.0.1:5191',viewport:{width:1440,height:900}},webServer:{command:'npm run dev -- --host 127.0.0.1 --port 5191 --strictPort',url:'http://127.0.0.1:5191'}})
