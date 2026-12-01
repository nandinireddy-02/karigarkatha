/** All 28 Indian States and 8 Union Territories in alphabetical order. */
export const indianStates = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
] as const

export type IndianState = (typeof indianStates)[number]
export type IndiaCitiesMap = Record<string, string[]>

let citiesCache: IndiaCitiesMap | null = null
let citiesPromise: Promise<IndiaCitiesMap> | null = null

/** Lazily load and cache the state-to-cities dataset so it stays out of the initial bundle. */
export async function loadIndiaCities(): Promise<IndiaCitiesMap> {
  if (citiesCache) return citiesCache
  if (!citiesPromise) {
    citiesPromise = import('../data/indiaCities.json').then((mod) => {
      citiesCache = mod.default as IndiaCitiesMap
      return citiesCache
    })
  }
  return citiesPromise
}

/** Return cities for a given state synchronously if already loaded, otherwise load async. */
export async function getCitiesForState(state: string): Promise<string[]> {
  if (!state) return []
  const map = await loadIndiaCities()
  return map[state] ?? []
}

export function getCachedCitiesForState(state: string): string[] | null {
  if (!state || !citiesCache) return null
  return citiesCache[state] ?? []
}

export function isValidIndianState(state: string): state is IndianState {
  return (indianStates as readonly string[]).includes(state)
}

export function validateShopLocation(state: string, city: string): { stateError: string | null; cityError: string | null } {
  const validState = isValidIndianState(state)
  const stateError = validState ? null : 'Select your state'
  if (!validState) {
    return { stateError, cityError: 'Select a state first' }
  }
  const cachedCities = getCachedCitiesForState(state)
  const validCity = Boolean(city) && (cachedCities === null || cachedCities.includes(city))
  return {
    stateError: null,
    cityError: validCity ? null : 'Select your city',
  }
}
