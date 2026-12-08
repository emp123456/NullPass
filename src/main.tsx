import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { NativeFrame } from './components/NativeFrame'
import { getNativeBridge } from './lib/native'
import './styles/global.css'
import './styles/app.css'

if (getNativeBridge()) {
  document.body.classList.add('native')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NativeFrame />
    <App />
  </StrictMode>,
)