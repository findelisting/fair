import { expect, test } from '@playwright/test'
import { isGatedPath, pilotDomains, pilotRoute, pilotSlugFromHost } from '../../lib/pilotHost'

const prod = { VERCEL_ENV: 'production' }

test('PH-1: domains: default thefinde.com; PILOT_DOMAINS list; localhost added outside production only', () => {
  expect(pilotDomains(prod)).toEqual(['thefinde.com'])
  expect(pilotDomains({ ...prod, PILOT_DOMAINS: ' TheFindeApp.com, .thefinde.com ' })).toEqual(['thefindeapp.com', 'thefinde.com'])
  expect(pilotDomains({})).toEqual(['thefinde.com', 'localhost'])
})

test('PH-2: a company subdomain gives its slug, with or without port and case', () => {
  const d = ['thefinde.com', 'localhost']
  expect(pilotSlugFromHost('acme.thefinde.com', d)).toBe('acme')
  expect(pilotSlugFromHost('ACME.TheFinde.com:443', d)).toBe('acme')
  expect(pilotSlugFromHost('acme.thefinde.com.', d)).toBe('acme')
  expect(pilotSlugFromHost('example.localhost:3100', d)).toBe('example')
})

test('PH-3: every other host is not a pilot host', () => {
  const d = ['thefinde.com', 'thefindeapp.com']
  for (const host of [
    null, '', 'thefinde.com', 'www.thefinde.com', 'fairafric.thefinde.com', 'fairafric-demo.thefindeapp.com',
    'a.b.thefinde.com', 'acme.thefinde.com.evil.com', 'acmethefinde.com', 'x.vercel.app', '127.0.0.1:3000',
    'localhost:3000', '-acme.thefinde.com', 'ac_me.thefinde.com',
  ]) {
    expect(pilotSlugFromHost(host, d), String(host)).toBeNull()
  }
})

test('PH-4: what a pilot host serves', () => {
  expect(pilotRoute('/')).toEqual({ kind: 'home' })
  expect(pilotRoute('/d/abc')).toEqual({ kind: 'pass', dashboard: true })
  for (const p of ['/r/x', '/p/x', '/f/x', '/f/x/thanks', '/c/x', '/o/x', '/code-inactive']) {
    expect(pilotRoute(p), p).toEqual({ kind: 'pass', dashboard: false })
  }
  for (const p of ['/dashboard', '/dashboard/codes', '/login', '/api/dashboard', '/api/login', '/co/acme', '/d/', '/r']) {
    expect(pilotRoute(p), p).toEqual({ kind: 'none' })
  }
})

test('PH-5: the demo gate covers the same paths as before', () => {
  for (const p of ['/admin', '/admin/new', '/dashboard', '/dashboard/codes', '/api/dashboard', '/api/dashboard/x', '/api/agent', '/api/agent/chat', '/api/insight-check', '/api/demo-state']) {
    expect(isGatedPath(p), p).toBe(true)
  }
  for (const p of ['/', '/login', '/api/login', '/p/dark-92', '/r/d92-at', '/d/x']) {
    expect(isGatedPath(p), p).toBe(false)
  }
})

test('PH-ASK: the public product agent endpoint exists on company hosts and is not behind the demo password (ADR 0018)', () => {
  expect(pilotRoute('/api/ask')).toEqual({ kind: 'pass', dashboard: false })
  expect(pilotRoute('/api/askx')).toEqual({ kind: 'none' })
  expect(pilotRoute('/api/dashboard')).toEqual({ kind: 'none' })
  expect(isGatedPath('/api/ask')).toBe(false)
})
