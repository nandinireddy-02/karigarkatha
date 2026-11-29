/**
 * What the agent sends to the karigar, in his language. Wording follows the approved
 * Flow 6 designs (Bengali WhatsApp, Hindi SMS); weights and dates stay as digits.
 * Languages without approved wording are sent in English only (no "EN:" line).
 *
 * A message is a list of parts; `{ b }` parts are bold.
 */
export type Part = string | { b: string }
export type Message = { title?: string; body: Part[]; en?: string }

type ReceiptData = { orderNo: string; grams: string; purity: string | null; due: string; balance: string }

const p = (purity: string | null) => (purity ? ` (${purity})` : '')

export function whatsappReceipt(lang: string | null, d: ReceiptData): Message {
  const en = `You received ${d.grams}${p(d.purity)}. Due ${d.due}. Your total balance: ${d.balance}`
  if (lang === 'Bengali')
    return {
      title: `রসিদ · ${d.orderNo}`,
      body: ['আপনি ', { b: d.grams }, ` সোনা${p(d.purity)} পেয়েছেন। জমার তারিখ: ${d.due}। আপনার মোট ব্যালেন্স: `, { b: d.balance }],
      en: `EN: ${en}`,
    }
  if (lang === 'Hindi')
    return {
      title: `रसीद · ${d.orderNo}`,
      body: ['आपको ', { b: d.grams }, ` सोना${p(d.purity)} मिला। तारीख ${d.due}। आपका कुल बैलेंस: `, { b: d.balance }],
      en: `EN: ${en}`,
    }
  return {
    title: `Receipt · ${d.orderNo}`,
    body: ['You received ', { b: d.grams }, `${p(d.purity)}. Due ${d.due}. Your total balance: `, { b: d.balance }],
  }
}

export function smsReceipt(lang: string | null, d: ReceiptData): Message {
  const en = `You got ${d.grams}${p(d.purity)}. Order ${d.orderNo}, due ${d.due}.`
  if (lang === 'Hindi')
    return { body: [`KarigarKhata: आपको ${d.grams} सोना${p(d.purity)} मिला। ऑर्डर ${d.orderNo}, तारीख ${d.due}।`], en: `EN: ${en}` }
  if (lang === 'Bengali')
    return {
      body: [`KarigarKhata: আপনি ${d.grams} সোনা${p(d.purity)} পেয়েছেন। ${d.orderNo}, জমার তারিখ ${d.due}।`],
      en: `EN: ${en}`,
    }
  return { body: [`KarigarKhata: ${en}`] }
}

export function whatsappReminder(lang: string | null, orderNo: string, due: string): Message {
  const en = `${orderNo} is due ${due}. How is the work going?`
  if (lang === 'Bengali') return { body: [`${orderNo} জমা দেওয়ার তারিখ ${due}। কাজ কেমন চলছে?`], en: `EN: ${en}` }
  if (lang === 'Hindi') return { body: [`${orderNo} की तारीख ${due} है। काम कैसा चल रहा है?`], en: `EN: ${en}` }
  return { body: [en] }
}

export function smsReminder(lang: string | null, orderNo: string, due: string, tomorrow: boolean): Message {
  const en = `${tomorrow ? 'Due tomorrow' : `Due ${due}`}. Reply 1 = OK, 2 = need more days`
  if (lang === 'Hindi')
    return { body: [`${orderNo} ${tomorrow ? 'कल तक' : `${due} तक`} देना है। जवाब दें: 1 = ठीक है, 2 = और दिन चाहिए`], en: `EN: ${en}` }
  if (lang === 'Bengali')
    return { body: [`${orderNo} জমা দেওয়ার তারিখ ${due}। উত্তর দিন: 1 = ঠিক আছে, 2 = আরও দিন লাগবে`], en: `EN: ${en}` }
  return { body: [`${orderNo}: ${en}`] }
}

export function newDateConfirm(lang: string | null, date: string): Message {
  const en = `OK. New date ${date}. The shop has been told.`
  if (lang === 'Bengali') return { body: [`ঠিক আছে। নতুন তারিখ ${date}। দোকানকে জানানো হয়েছে।`], en: `EN: ${en}` }
  if (lang === 'Hindi') return { body: [`ठीक है। नई तारीख ${date}। दुकान को बता दिया गया है।`], en: `EN: ${en}` }
  return { body: [en] }
}

/** Spoken numbers for the voice call: 0.5 → "zero point five zero zero". */
export function spokenGrams(g: number): string {
  const digits = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
  const [whole, frac] = Math.abs(g).toFixed(3).split('.')
  return `${spokenInt(Number(whole))} point ${[...frac].map((c) => digits[Number(c)]).join(' ')}`
}

function spokenInt(n: number): string {
  const ones = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
    'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
  if (n < 20) return ones[n]
  if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? `-${ones[n % 10]}` : '')
  if (n < 1000) return `${ones[Math.floor(n / 100)]} hundred${n % 100 ? ` ${spokenInt(n % 100)}` : ''}`
  return `${spokenInt(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${spokenInt(n % 1000)}` : ''}`
}
