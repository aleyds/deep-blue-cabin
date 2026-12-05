import {createRoot} from 'react-dom/client'
import './ui/foundation.css'
import './ui/cabin.css'
import './ui/room-hud.css'
import './ui/room-panels.css'
import {Cabin} from './ui/Cabin'
createRoot(document.getElementById('root')!).render(<Cabin/>)
