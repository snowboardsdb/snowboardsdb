import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"

import type { Snowboard } from "../src/db/model.ts"
import { slug } from "../src/db/slug.ts"

const spotlightNames: Record<string, string[]> = {
    CAPiTA: ["THE MATRIARCH", "MIA BROOKES PRO", "SIDEWINDER"],
}

const riderFeatureNames: Record<string, Record<string, string>> = {
    "capita/W2024_2025": { MEN: "AERONAUT", WOMEN: "PARADISE", YOUTH: "CHILDREN OF THE GNAR" },
    "capita/W2025_2026": { MEN: "DARK HORSE", WOMEN: "BIRDS OF A FEATHER", YOUTH: "CHILDREN OF THE GNAR" },
    "capita/W2026_2027": { WOMEN: "MIA BROOKES PRO", YOUTH: "YOUTH BRIGADE" },
    "lib-tech/W2022_2023": { MEN: "Jamie Lynn '96", WOMEN: "No. 43", YOUTH: "T.Ripper" },
    "lib-tech/W2026_2027": { MEN: "Apex Orca II", WOMEN: "Dynamiss", YOUTH: "Off Ramp S" },
    "gnu/W2022_2023": { MEN: "4x4", WOMEN: "Ladies Choice", YOUTH: "Young Money" },
    "gnu/W2026_2027": { MEN: "S Corp", WOMEN: "Pepper", YOUTH: "Money S" },
    "jones/W2022_2023": { MEN: "Tweaker", WOMEN: "Airheart 2.0", YOUTH: "Ultra Prodigy" },
    "jones/W2026_2027": { MEN: "TwinCraft", WOMEN: "Women's Tweaker 2.0", YOUTH: "Flagship Junior" },
    "nitro/W2026_2027": { MEN: "Team", WOMEN: "Fate Pro", YOUTH: "Future Team Pro MK" },
}

function sampleOf(board: Snowboard) {
    return {
        name: board.name,
        slug: slug(board.name),
        brandname: board.brandname,
        season: board.season,
        ...(board.imageUrl ? { imageUrl: board.imageUrl } : {}),
    }
}

function cardOf(board: Snowboard) {
    const { specs: _specs, imagesBySize: _imagesBySize, ...card } = board
    return { ...card, slug: slug(board.name) }
}

// A season file is { updated, boards }. `updated` (YYYY-MM-DD) is the last change to that catalog; Last Updates sorts on it.
function readSeasonFile(file: string, raw: unknown): { updated: string, boards: Snowboard[] } {
    const record = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as { updated?: unknown, boards?: unknown } : undefined
    const updated = record?.updated
    if (typeof updated !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(updated) || !Array.isArray(record?.boards)) {
        throw new Error(`${file} must be { "updated": "YYYY-MM-DD", "boards": [...] }. Set updated when this season catalog changes so Last Updates can sort it.`)
    }
    return { updated, boards: record.boards as Snowboard[] }
}

export async function splitCatalog(sourceDir: string, outDir: string) {
    const files = (await readdir(sourceDir))
        .filter(name => name.endsWith(".json") && name !== "brands.json")
        .sort()

    const groups = new Map<string, {
        brandname: string
        seasons: Snowboard["season"][]
        bySeason: Map<Snowboard["season"], { updated: string, boards: Snowboard[] }>
    }>()

    for (const file of files) {
        const { updated, boards } = readSeasonFile(file, JSON.parse(await readFile(path.join(sourceDir, file), "utf8")))
        const seasons = new Set(boards.map(board => board.season))
        if (seasons.size !== 1) throw new Error(`${file} must contain one season`)
        const season = boards[0]?.season
        if (!season) throw new Error(`${file} has no boards`)
        const brandname = boards[0].brandname
        let group = groups.get(brandname)
        if (!group) {
            group = { brandname, seasons: [], bySeason: new Map() }
            groups.set(brandname, group)
        }
        if (!group.seasons.includes(season)) group.seasons.push(season)
        const existing = group.bySeason.get(season)
        if (existing && existing.updated !== updated) throw new Error(`${file} updated date ${updated} does not match ${existing.updated}`)
        if (existing) existing.boards.push(...boards)
        else group.bySeason.set(season, { updated, boards: [...boards] })
    }

    await rm(outDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    await mkdir(outDir, { recursive: true })

    const catalogs = []
    for (const group of [...groups.values()].sort((left, right) => left.brandname.localeCompare(right.brandname))) {
        const latest = [...group.seasons].sort().at(-1)
        if (!latest) continue
        const latestEntry = group.bySeason.get(latest)
        const latestBoards = latestEntry?.boards ?? []
        const sample = latestBoards[0]
        if (!latestEntry || !sample) continue
        const spotlight = (spotlightNames[group.brandname] ?? []).flatMap(name => {
            const board = latestBoards.find(item => item.name === name)
            return board ? [sampleOf(board)] : []
        })
        const brandSlug = slug(group.brandname)
        const updates = [...group.bySeason.entries()].map(([season, entry]) => ({
            season,
            updated: entry.updated,
            sample: sampleOf(entry.boards[0]),
        }))
        catalogs.push({
            brandname: group.brandname,
            slug: brandSlug,
            latest,
            seasons: group.seasons,
            updated: latestEntry.updated,
            count: latestBoards.length,
            sample: sampleOf(sample),
            updates,
            ...(spotlight.length ? { spotlight } : {}),
        })

        for (const [season, { boards }] of group.bySeason) {
            const seen = new Set<string>()
            const lineupDir = path.join(outDir, "lineups", brandSlug)
            const boardDir = path.join(outDir, "boards", brandSlug, season)
            await mkdir(lineupDir, { recursive: true })
            await mkdir(boardDir, { recursive: true })
            const [lead, ...rest] = boards.map(cardOf)
            rest.sort((left, right) => left.name.localeCompare(right.name))
            const cards = lead ? [lead, ...rest] : rest
            const features = Object.fromEntries(Object.entries(riderFeatureNames[`${brandSlug}/${season}`] ?? {}).flatMap(([rider, name]) => {
                const board = cards.find(card => card.name === name)
                return board ? [[rider, board.slug]] : []
            }))
            await writeFile(path.join(lineupDir, `${season}.json`), JSON.stringify({
                brandname: group.brandname,
                slug: brandSlug,
                season,
                ...(Object.keys(features).length ? { features } : {}),
                boards: cards,
            }))
            for (const board of boards) {
                const boardSlug = slug(board.name)
                if (seen.has(boardSlug)) {
                    throw new Error(`Duplicate slug ${boardSlug} in ${group.brandname} ${season}`)
                }
                seen.add(boardSlug)
                await writeFile(path.join(boardDir, `${boardSlug}.json`), JSON.stringify({ ...board, slug: boardSlug }))
            }
        }
    }

    await writeFile(path.join(outDir, "catalogs.json"), JSON.stringify(catalogs))
    return catalogs
}
