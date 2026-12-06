// Firestore/Storage rules against the emulators (pnpm test:rules). Pins ADR-011: only allow-listed
// accounts write; nobody touches allowlist, aiConfig or aiSpend from the app.
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { readFileSync } from 'node:fs'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { ref, uploadBytes } from 'firebase/storage'
const root = new URL('..', import.meta.url).pathname
const env = await initializeTestEnvironment({
  projectId: 'demo-homie',
  firestore: { rules: readFileSync(`${root}/firestore.rules`, 'utf8'), host: '127.0.0.1', port: 8080 },
  storage: { rules: readFileSync(`${root}/storage.rules`, 'utf8'), host: '127.0.0.1', port: 9199 },
})
await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'allowlist/owner@example.com'), { note: 'x' }))
const owner = env.authenticatedContext('u1', { email: 'Owner@example.com', email_verified: true })
const stranger = env.authenticatedContext('u2', { email: 'stranger@example.com', email_verified: true })
const site = (uid) => ({ members: { [uid]: 'owner' }, name: 'x', twinJson: '{}' })
let ok = 0, bad = 0
const t = async (name, p) => { try { await p; ok++; console.log('✓', name) } catch (e) { bad++; console.log('✗', name, e.message) } }
await t('owner reads own missing site', assertSucceeds(getDoc(doc(owner.firestore(), 'sites/u1'))))
await t('owner creates own site', assertSucceeds(setDoc(doc(owner.firestore(), 'sites/u1'), site('u1'))))
await t('owner updates own site', assertSucceeds(setDoc(doc(owner.firestore(), 'sites/u1'), { twinJson: '{"a":1}' }, { merge: true })))
await t('stranger cannot create a site', assertFails(setDoc(doc(stranger.firestore(), 'sites/u2'), site('u2'))))
await t('stranger cannot write a profile', assertFails(setDoc(doc(stranger.firestore(), 'users/u2'), { locale: 'nl' })))
await t('stranger cannot read the owner site', assertFails(getDoc(doc(stranger.firestore(), 'sites/u1'))))
await t('nobody reads aiConfig', assertFails(getDoc(doc(owner.firestore(), 'aiConfig/global'))))
await t('nobody writes the allowlist', assertFails(setDoc(doc(stranger.firestore(), 'allowlist/stranger@example.com'), { a: 1 })))
await t('nobody writes aiSpend', assertFails(setDoc(doc(owner.firestore(), 'aiSpend/2026-12'), { costEur: 0 })))
const ev = { status: 'uploaded', storagePath: 'sites/u1/evidence/a.jpg', kind: 'panel_photo', contentType: 'image/jpeg' }
await t('evidence needs uploadedBy', assertFails(setDoc(doc(owner.firestore(), 'sites/u1/evidence/e1'), ev)))
await t('owner registers evidence', assertSucceeds(setDoc(doc(owner.firestore(), 'sites/u1/evidence/e2'), { ...ev, uploadedBy: 'u1' })))
const img = new Uint8Array([1, 2, 3])
await t('owner uploads a photo', assertSucceeds(uploadBytes(ref(owner.storage(), 'sites/u1/evidence/a.jpg'), img, { contentType: 'image/jpeg' })))
await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'sites/u2'), site('u2')))
await t('stranger cannot upload even to own site', assertFails(uploadBytes(ref(stranger.storage(), 'sites/u2/evidence/a.jpg'), img, { contentType: 'image/jpeg' })))
await env.cleanup()
console.log(`${ok} passed, ${bad} failed`)
process.exit(bad ? 1 : 0)
