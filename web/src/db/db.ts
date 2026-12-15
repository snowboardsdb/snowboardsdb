import { useEffect, useMemo, useState } from "react"

import { boardUrl, CatalogEntry, lineupUrl, LineupFile, withRiderFeature } from "./catalog"
import { Brand, Season, Snowboard } from "./model"
import { slug } from "./slug"

const jsonCache = new Map<string, Promise<unknown>>()

function loadJson<T>(url: string): Promise<T> {
    const existing = jsonCache.get(url)
    if (existing) return existing as Promise<T>

    const pending = fetch(url).then(response => {
        if (!response.ok) throw new Error(`${response.status} ${url}`)
        return response.json() as Promise<T>
    })
    jsonCache.set(url, pending)
    pending.catch(() => {
        if (jsonCache.get(url) === pending) jsonCache.delete(url)
    })
    return pending
}

function useJson<T>(url: string | undefined): T | undefined {
    const [state, setState] = useState<{ url: string, data: T } | undefined>()

    useEffect(() => {
        if (!url) return
        let active = true
        loadJson<T>(url).then(data => {
            if (active) setState({ url, data })
        }).catch(() => {
            if (active) setState(undefined)
        })
        return () => { active = false }
    }, [url])

    if (!url || state?.url !== url) return undefined
    return state.data
}

if (typeof indexedDB !== "undefined") {
    indexedDB.deleteDatabase("Snowboards")
}

export function useBrands(): Brand[] | undefined {
    return useJson<Brand[]>("/snowboards/brands.json")
}

export function useCatalogs(): CatalogEntry[] | undefined {
    return useJson<CatalogEntry[]>("/snowboards/catalog/catalogs.json")
}

export function useLineup(brandSlug?: string, season?: string) {
    return useJson<LineupFile>(brandSlug && season ? lineupUrl(brandSlug, season) : undefined)
}

export function useSnowboards(
    query: { slug?: string, brandname?: string, season?: string },
    filter: { riders?: string[] },
    _deps?: unknown[],
) {
    const key = query.slug ?? (query.brandname ? slug(query.brandname) : undefined)
    const lineup = useJson<LineupFile>(key && query.season ? lineupUrl(key, query.season) : undefined)

    return useMemo(() => {
        const boards = (lineup?.boards ?? []).filter(board => {
            if (!board.riders) return true
            if (filter.riders) return board.riders.some(rider => filter.riders?.includes(rider))
            return true
        })
        const rider = filter.riders?.length === 1 ? filter.riders[0] : undefined
        return withRiderFeature(boards, rider ? lineup?.features?.[rider] : undefined)
    }, [lineup, filter])
}

export function useSeasons({ slug: slugValue, brandname }: { slug?: string, brandname?: string } = {}) {
    const catalogs = useCatalogs()
    const key = slugValue ?? (brandname ? slug(brandname) : undefined)

    return useMemo(() => {
        if (!catalogs || !key) return [] as Season[]
        return catalogs.find(catalog => catalog.slug === key)?.seasons ?? []
    }, [catalogs, key])
}

export function useSnowboard(brand?: string, season?: string, name?: string): Snowboard | null | undefined {
    const [board, setBoard] = useState<Snowboard | null | undefined>(undefined)
    const brandKey = brand ? slug(brand) : undefined
    const nameKey = name ? slug(name) : undefined

    useEffect(() => {
        if (!brandKey || !season || !nameKey) return
        let active = true
        setBoard(undefined)
        loadJson<Snowboard>(boardUrl(brandKey, season, nameKey)).then(value => {
            if (active) setBoard(value)
        }).catch(() => {
            if (active) setBoard(null)
        })
        return () => { active = false }
    }, [brandKey, season, nameKey])

    return board
}
