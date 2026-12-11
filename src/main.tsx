import {createRoot} from 'react-dom/client'
import './ui/foundation.css'
import './ui/cabin.css'
import './ui/room-hud.css'
import './ui/room-panels.css'
import {App} from './App'
createRoot(document.getElementById('root')!).render(<App/>)
