import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import ErrorBoundary from './ErrorBoundary.tsx'

// Quota guard: when any localStorage write overflows, drop the bulky employee mirrors and old caches, then retry once.
const nativeSetItem = Storage.prototype.setItem
Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
  try {
    nativeSetItem.call(this, key, value)
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'QuotaExceededError')) throw error
    for (let i = this.length - 1; i >= 0; i -= 1) {
      const name = this.key(i)
      if (name && name !== key && /^hr_emp_master_|cache/i.test(name)) this.removeItem(name)
    }
    nativeSetItem.call(this, key, value)
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
