/**
 * Google sign-in and cloud sync of the twin (ADR-008). The plan always lives in the browser
 * first; once signed in it is mirrored to `sites/{uid}` so it follows you from phone to laptop.
 * Firestore has no nested arrays (room polygons), so the twin is stored as JSON text.
 */
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut as fbSignOut } from 'firebase/auth'
import { doc, getDoc, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore'
import { firebase } from './firebase'
import { useApp } from '@/app/store'
import { Site } from '@/domain/model'

let started = false
let unsubscribeSave: (() => void) | null = null

export function startSync() {
  const app = firebase()
  if (!app || started) return
  started = true
  onAuthStateChanged(getAuth(app), async (user) => {
    unsubscribeSave?.()
    unsubscribeSave = null
    useApp.setState({ user: user ? { uid: user.uid, email: user.email ?? '', name: user.displayName ?? user.email ?? '' } : null })
    if (!user) return
    const db = getFirestore(app)
    const ref = doc(db, 'sites', user.uid)
    try {
      const snap = await getDoc(ref)
      const remote = snap.exists() ? Site.safeParse(JSON.parse(String(snap.get('twinJson') ?? 'null'))) : null
      const local = useApp.getState().site
      // Newest wins: a plan edited offline on this device beats an older cloud copy.
      if (remote?.success && remote.data.updatedAt > local.updatedAt) useApp.getState().loadSite(remote.data)
      else await save(ref, user.uid, local, !snap.exists())
    } catch (e) {
      console.warn('sync: load failed', e)
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    unsubscribeSave = useApp.subscribe((s, prev) => {
      if (s.site === prev.site) return
      clearTimeout(timer)
      timer = setTimeout(() => save(ref, user.uid, s.site, false).catch((e) => console.warn('sync: save failed', e)), 1500)
    })
  })
}

function save(ref: ReturnType<typeof doc>, uid: string, site: Site, create: boolean) {
  return setDoc(
    ref,
    { ...(create ? { members: { [uid]: 'owner' } } : {}), name: site.name, twinJson: JSON.stringify(site), updatedAt: serverTimestamp() },
    { merge: true },
  )
}

export async function signIn() {
  const app = firebase()
  if (!app) return
  await signInWithPopup(getAuth(app), new GoogleAuthProvider())
}

export async function signOut() {
  const app = firebase()
  if (app) await fbSignOut(getAuth(app))
}
