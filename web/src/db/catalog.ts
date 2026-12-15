import { Season, Snowboard } from "./model"
import { slug } from "./slug"

export type CatalogSample = {
    name: string
    slug: string
    brandname: string
    season: Season
    imageUrl?: string
}

export type CatalogEntry = {
    brandname: string
    slug: string
    latest: Season
    seasons: Season[]
    added: string
    count: number
    sample: CatalogSample
    spotlight?: CatalogSample[]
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
