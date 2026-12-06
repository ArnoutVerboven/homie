/**
 * Firebase wiring. Without a web config (`.env`, see .env.example) the app runs in demo mode:
 * sample site, playbook "AI", nothing leaves the browser.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, initializeFirestore, persistentLocalCache } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions'
import { connectStorageEmulator, getStorage } from 'firebase/storage'
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check'
import { firebaseConfig } from './config'

export { demoMode } from './config'

export const REGION = 'europe-west1'

const env = import.meta.env
const config = firebaseConfig

let app: FirebaseApp | null = null

export function firebase() {
  if (!config) return null
  if (!app) {
    app = initializeApp(config)
    if (env.VITE_FIREBASE_APPCHECK_SITE_KEY) {
      initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(env.VITE_FIREBASE_APPCHECK_SITE_KEY), isTokenAutoRefreshEnabled: true })
    }
    // Offline-first: the twin must open in a basement with no signal, next to the panel.
    initializeFirestore(app, { localCache: persistentLocalCache() })
    if (env.VITE_USE_EMULATORS === '1') {
      connectAuthEmulator(getAuth(app), 'http://127.0.0.1:9099', { disableWarnings: true })
      connectFirestoreEmulator(getFirestore(app), '127.0.0.1', 8080)
      connectStorageEmulator(getStorage(app), '127.0.0.1', 9199)
      connectFunctionsEmulator(getFunctions(app, REGION), '127.0.0.1', 5001)
    }
  }
  return app
}
