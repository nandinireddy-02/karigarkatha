import { useEffect, useState } from 'react'

import { getCachedCitiesForState, getCitiesForState, indianStates } from './indianStates'
import { SearchableSelect } from './SearchableSelect'

type AsyncCityState = {
  state: string
  cities: string[]
  error: boolean
}

/**
 * Reusable State (all 28 Indian States + 8 UTs) and dynamic City searchable dropdowns.
 * City stays disabled until a State is chosen and clears automatically when the State changes.
 */
export function StateCityFields({
  state,
  city,
  onStateChange,
  onCityChange,
  stateError,
  cityError,
}: {
  state: string
  city: string
  onStateChange: (state: string) => void
  onCityChange: (city: string) => void
  stateError?: string | null
  cityError?: string | null
}) {
  const [asyncResult, setAsyncResult] = useState<AsyncCityState | null>(null)
  const cached = getCachedCitiesForState(state)

  useEffect(() => {
    if (!state || cached) return

    let active = true
    getCitiesForState(state)
      .then((list) => {
        if (active) setAsyncResult({ state, cities: list, error: false })
      })
      .catch(() => {
        if (active) setAsyncResult({ state, cities: [], error: true })
      })
    return () => {
      active = false
    }
  }, [state, cached])

  const cities = !state ? [] : (cached ?? (asyncResult?.state === state ? asyncResult.cities : []))
  const loadingCities = Boolean(state) && !cached && asyncResult?.state !== state
  const loadError = Boolean(state) && !cached && asyncResult?.state === state && asyncResult.error

  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <SearchableSelect
        label="State"
        value={state}
        options={indianStates}
        placeholder="Select State..."
        searchPlaceholder="Search state or UT..."
        emptyText="No matching state found"
        error={stateError}
        onChange={(nextState) => {
          if (nextState !== state) {
            onStateChange(nextState)
            onCityChange('')
          }
        }}
      />
      <SearchableSelect
        label="City"
        value={city}
        options={cities}
        placeholder="Select City..."
        searchPlaceholder="Search city or town..."
        disabled={!state}
        loading={loadingCities}
        loadingText="Loading cities…"
        emptyText={loadError ? 'Unable to load cities. Try again.' : 'No matching cities found'}
        hint={!state ? 'Select a state first' : undefined}
        error={cityError}
        onChange={onCityChange}
      />
    </div>
  )
}
