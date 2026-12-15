import { Season, Snowboard } from "./model"
import { slug } from "./slug"

export type CatalogSample = {
    name: string
    slug: string
    brandname: string
    season: Season
    imageUrl?: string
}

export type CatalogUpdate = {
    season: Season
    updated: string
    sample: CatalogSample
}

export type CatalogEntry = {
    brandname: string
    slug: string
    latest: Season
    seasons: Season[]
    updated: string
    count: number
    sample: CatalogSample
    spotlight?: CatalogSample[]
    updates: CatalogUpdate[]
}

export function lastUpdates<T extends { brandname: string, updates?: CatalogUpdate[] }>(catalogs: T[]) {
    return catalogs.flatMap(catalog => (catalog.updates ?? []).map(update => ({
        name: catalog.brandname,
        season: update.season,
        updated: update.updated,
        sample: update.sample,
    }))).sort((left, right) => {
        if (left.updated !== right.updated) return left.updated < right.updated ? 1 : -1
        const byName = left.name.localeCompare(right.name)
        if (byName) return byName
        return left.season < right.season ? -1 : left.season > right.season ? 1 : 0
    })
}

export type LineupCard = Omit<Snowboard, "specs" | "imagesBySize"> & {
    slug: string
}

export type LineupFile = {
    brandname: string
    slug: string
    season: Season
    boards: LineupCard[]
    features?: Record<string, string>
}

const riderOrder = ["MEN", "WOMEN", "YOUTH"]

export function riderOptions(boards: { riders?: string[] }[]): string[] {
    const present = new Set(boards.flatMap(board => board.riders ?? []))
    return riderOrder.filter(option => present.has(option))
}

export function withRiderFeature<T extends { slug: string }>(boards: T[], featureSlug?: string): T[] {
    if (!featureSlug) return boards
    const index = boards.findIndex(board => board.slug === featureSlug)
    if (index <= 0) return boards
    return [boards[index], ...boards.slice(0, index), ...boards.slice(index + 1)]
}

export function lineupUrl(brand: string, season: string) {
    return `/snowboards/catalog/lineups/${encodeURIComponent(slug(brand))}/${encodeURIComponent(season)}.json`
}

export function boardUrl(brand: string, season: string, name: string) {
    return `/snowboards/catalog/boards/${encodeURIComponent(slug(brand))}/${encodeURIComponent(season)}/${encodeURIComponent(slug(name))}.json`
}
