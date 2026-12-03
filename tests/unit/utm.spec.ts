import { expect, test } from '@playwright/test'
import { withUtm } from '../../lib/utm'
import { scanGeo } from '../../lib/ua'

test('UTM-1: Finde links to a company website carry UTM tags', () => {
  expect(withUtm('https://acme.example/bar', 'acme-pilot', 'acme-bar')).toBe(
    'https://acme.example/bar?utm_source=finde&utm_medium=qr&utm_campaign=acme-pilot&utm_content=acme-bar',
  )
})

test('UTM-2: existing query and utm values are kept', () => {
  expect(withUtm('https://acme.example/bar?ref=x&utm_source=own', 'c', 'k')).toBe(
    'https://acme.example/bar?ref=x&utm_source=own&utm_medium=qr&utm_campaign=c&utm_content=k',
  )
})

test('GEO-1: unknown or malformed geo headers become null', () => {
  expect(scanGeo(new Headers())).toEqual({ country: null, city: null })
  expect(scanGeo(new Headers({ 'x-vercel-ip-country': 'XX', 'x-vercel-ip-city': '%E0%A4%A' }))).toEqual({ country: null, city: null })
  expect(scanGeo(new Headers({ 'x-vercel-ip-country': 'Ghana', 'x-vercel-ip-city': 'A%0Accra' }))).toEqual({ country: null, city: 'Accra' })
  expect(scanGeo(new Headers({ 'x-vercel-ip-city': 'x'.repeat(200) })).city).toHaveLength(80)
})
