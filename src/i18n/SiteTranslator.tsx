import { useEffect } from 'react'

import { useAppStore } from '../data/store'

const SUPPORTED_LANGS = new Set(['en', 'te', 'hi', 'bn', 'ta', 'mr', 'gu', 'kn'])

const originalTextMap = new WeakMap<Text, string>()
const appliedTextMap = new WeakMap<Text, string>()
const originalPlaceholderMap = new WeakMap<HTMLInputElement | HTMLTextAreaElement, string>()
const appliedPlaceholderMap = new WeakMap<HTMLInputElement | HTMLTextAreaElement, string>()

const trackedNodes = new Set<Text>()
const trackedInputs = new Set<HTMLInputElement | HTMLTextAreaElement>()

const memoryCache = new Map<string, Record<string, string>>()

function loadCache(lang: string): Record<string, string> {
  const existing = memoryCache.get(lang)
  if (existing) return existing
  try {
    const raw = localStorage.getItem(`kk_tr_v1_${lang}`)
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {}
    memoryCache.set(lang, parsed)
    return parsed
  } catch {
    const empty: Record<string, string> = {}
    memoryCache.set(lang, empty)
    return empty
  }
}

function saveCache(lang: string, cache: Record<string, string>) {
  try {
    localStorage.setItem(`kk_tr_v1_${lang}`, JSON.stringify(cache))
  } catch {
    // ignore storage quota errors
  }
}

function shouldSkipText(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length < 2) return true
  if (/^[A-Z]{1,3}$/.test(trimmed)) return true // Avatar initials like SD, RM, CH
  if (/^[\d\s₹$.,:%+\-–—/·•()|]+$/.test(trimmed)) return true // Numbers, symbols, currency
  if (/^\d+(\.\d+)?\s*(g|kg|ms|s|min|hr|KB|MB|%)$/i.test(trimmed)) return true // Weights & units
  if (/^#[A-Z0-9-]+$/i.test(trimmed)) return true // Order IDs like #A-118
  if (/^\+?[\d\s()-]{7,}$/.test(trimmed)) return true // Phone numbers
  if (/^(https?:\/\/|localhost:|\/api\/)/i.test(trimmed)) return true
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true
  if (/^(24K|22K|18K|14K|999|925|XXXX\s+XXXX\s+\d{4})$/.test(trimmed)) return true
  return false
}

function isIgnoredElement(el: Element | null): boolean {
  if (!el) return true
  const tag = el.tagName
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'CODE' || tag === 'PRE' || tag === 'SVG') {
    return true
  }
  return Boolean(el.closest('[data-no-translate="true"]'))
}

async function translateSingle(text: string, targetLang: string): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
    targetLang,
  )}&dt=t&q=${encodeURIComponent(text)}`
  const res = await fetch(url)
  if (!res.ok) return text
  const data = (await res.json()) as Array<Array<[string, string]>>
  const segments = data?.[0]
  if (!Array.isArray(segments)) return text
  const joined = segments.map((seg) => seg?.[0] ?? '').join('')
  return joined || text
}

async function translateBatch(texts: string[], targetLang: string, cache: Record<string, string>) {
  const unique = Array.from(new Set(texts)).filter((t) => !cache[t])
  if (unique.length === 0) return

  // Translate in small chunks joined by a unique delimiter to keep requests fast
  const DELIM = '\n[[[KK_SEP]]]\n'
  const CHUNK_SIZE = 18

  for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
    const chunk = unique.slice(i, i + CHUNK_SIZE)
    const joined = chunk.join(DELIM)
    try {
      const translatedJoined = await translateSingle(joined, targetLang)
      const parts = translatedJoined.split(/\s*\[\[\[KK_SEP\]\]\]\s*/)
      if (parts.length === chunk.length) {
        chunk.forEach((src, idx) => {
          cache[src] = parts[idx]?.trim() || src
        })
      } else {
        // Fallback to individual translation if delimiter was altered
        await Promise.all(
          chunk.map(async (src) => {
            try {
              cache[src] = await translateSingle(src, targetLang)
            } catch {
              cache[src] = src
            }
          }),
        )
      }
    } catch {
      // ignore network error; keep original text
    }
  }
  saveCache(targetLang, cache)
}

function applyTranslationToNode(node: Text, lang: string, cache: Record<string, string>) {
  const original = originalTextMap.get(node)
  if (!original) return
  if (lang === 'en') {
    if (node.nodeValue !== original) {
      appliedTextMap.set(node, original)
      node.nodeValue = original
    }
    return
  }
  const trimmed = original.trim()
  const translated = cache[trimmed]
  if (!translated) return
  const leading = original.slice(0, original.indexOf(trimmed))
  const trailing = original.slice(original.indexOf(trimmed) + trimmed.length)
  const finalStr = `${leading}${translated}${trailing}`
  if (node.nodeValue !== finalStr) {
    appliedTextMap.set(node, finalStr)
    node.nodeValue = finalStr
  }
}

function applyTranslationToInput(el: HTMLInputElement | HTMLTextAreaElement, lang: string, cache: Record<string, string>) {
  const original = originalPlaceholderMap.get(el)
  if (!original) return
  if (lang === 'en') {
    if (el.placeholder !== original) {
      appliedPlaceholderMap.set(el, original)
      el.placeholder = original
    }
    return
  }
  const translated = cache[original.trim()]
  if (!translated) return
  if (el.placeholder !== translated) {
    appliedPlaceholderMap.set(el, translated)
    el.placeholder = translated
  }
}

export function SiteTranslator() {
  const appLanguage = useAppStore((s) => s.shop.appLanguage)
  const lang = SUPPORTED_LANGS.has(appLanguage) ? appLanguage : 'en'

  useEffect(() => {
    document.documentElement.lang = lang
    let cancelled = false
    let debounceTimer: number | null = null

    const scanAndTranslate = async () => {
      if (cancelled || !document.body) return
      const cache = lang === 'en' ? {} : loadCache(lang)
      const missing: string[] = []

      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      let current = walker.nextNode()
      while (current) {
        const textNode = current as Text
        if (!isIgnoredElement(textNode.parentElement)) {
          const val = textNode.nodeValue ?? ''
          const previouslyApplied = appliedTextMap.get(textNode)
          if (previouslyApplied === undefined || val !== previouslyApplied) {
            if (!shouldSkipText(val)) {
              originalTextMap.set(textNode, val)
              trackedNodes.add(textNode)
            }
          }
          const orig = originalTextMap.get(textNode)
          if (orig) {
            if (lang === 'en') {
              applyTranslationToNode(textNode, 'en', cache)
            } else {
              const key = orig.trim()
              if (cache[key]) {
                applyTranslationToNode(textNode, lang, cache)
              } else {
                missing.push(key)
              }
            }
          }
        }
        current = walker.nextNode()
      }

      const inputs = document.body.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[placeholder], textarea[placeholder]')
      inputs.forEach((el) => {
        if (isIgnoredElement(el)) return
        const ph = el.placeholder ?? ''
        const prevApplied = appliedPlaceholderMap.get(el)
        if (prevApplied === undefined || ph !== prevApplied) {
          if (!shouldSkipText(ph)) {
            originalPlaceholderMap.set(el, ph)
            trackedInputs.add(el)
          }
        }
        const orig = originalPlaceholderMap.get(el)
        if (orig) {
          if (lang === 'en') {
            applyTranslationToInput(el, 'en', cache)
          } else {
            const key = orig.trim()
            if (cache[key]) {
              applyTranslationToInput(el, lang, cache)
            } else {
              missing.push(key)
            }
          }
        }
      })

      if (lang !== 'en' && missing.length > 0 && !cancelled) {
        await translateBatch(missing, lang, cache)
        if (cancelled) return
        trackedNodes.forEach((node) => {
          if (node.isConnected) applyTranslationToNode(node, lang, cache)
          else trackedNodes.delete(node)
        })
        trackedInputs.forEach((el) => {
          if (el.isConnected) applyTranslationToInput(el, lang, cache)
          else trackedInputs.delete(el)
        })
      }
    }

    void scanAndTranslate()

    const observer = new MutationObserver(() => {
      if (cancelled) return
      if (debounceTimer !== null) window.clearTimeout(debounceTimer)
      debounceTimer = window.setTimeout(() => {
        void scanAndTranslate()
      }, 90)
    })

    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      })
    }

    return () => {
      cancelled = true
      if (debounceTimer !== null) window.clearTimeout(debounceTimer)
      observer.disconnect()
    }
  }, [lang])

  return null
}
