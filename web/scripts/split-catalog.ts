import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"

import type { Snowboard } from "../src/db/model.ts"
import { slug } from "../src/db/slug.ts"

const spotlightNames: Record<string, string[]> = {
    CAPiTA: ["AERONAUT LTD", "INDOOR SURVIVAL", "D.O.A."],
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

export async function splitCatalog(sourceDir: string, outDir: string) {
    const added = JSON.parse(await readFile(path.join(sourceDir, "added.json"), "utf8")) as Record<string, Record<string, string>>
    const addedOn = (brandSlug: string, season: string) => {
        const date = added[brandSlug]?.[season]
        if (!date) throw new Error(`Missing added date for ${brandSlug} ${season}`)
        return date
    }
    const files = (await readdir(sourceDir))
        .filter(name => name.endsWith(".json") && name !== "brands.json" && name !== "added.json")
        .sort()

    const groups = new Map<string, {
        brandname: string
        seasons: Snowboard["season"][]
        bySeason: Map<string, Snowboard[]>
    }>()

    for (const file of files) {
        const boards = JSON.parse(await readFile(path.join(sourceDir, file), "utf8")) as Snowboard[]
        for (const board of boards) {
            let group = groups.get(board.brandname)
            if (!group) {
                group = { brandname: board.brandname, seasons: [], bySeason: new Map() }
                groups.set(board.brandname, group)
            }
            if (!group.seasons.includes(board.season)) group.seasons.push(board.season)
            const list = group.bySeason.get(board.season) ?? []
            list.push(board)
            group.bySeason.set(board.season, list)
        }
    }

    await rm(outDir, { recursive: true, force: true })
    await mkdir(outDir, { recursive: true })

    const catalogs = []
    for (const group of [...groups.values()].sort((left, right) => left.brandname.localeCompare(right.brandname))) {
        const latest = [...group.seasons].sort().at(-1)
        if (!latest) continue
        const latestBoards = group.bySeason.get(latest) ?? []
        const sample = latestBoards[0]
        if (!sample) continue
        const spotlight = (spotlightNames[group.brandname] ?? []).flatMap(name => {
            const board = latestBoards.find(item => item.name === name)
            return board ? [sampleOf(board)] : []
        })
        const brandSlug = slug(group.brandname)
        catalogs.push({
            brandname: group.brandname,
            slug: brandSlug,
            latest,
            seasons: group.seasons,
            added: addedOn(brandSlug, latest),
            count: latestBoards.length,
            sample: sampleOf(sample),
            ...(spotlight.length ? { spotlight } : {}),
        })
        for (const season of group.seasons) addedOn(brandSlug, season)

        for (const [season, boards] of group.bySeason) {
            const seen = new Set<string>()
            const lineupDir = path.join(outDir, "lineups", brandSlug)
            const boardDir = path.join(outDir, "boards", brandSlug, season)
            await mkdir(lineupDir, { recursive: true })
            await mkdir(boardDir, { recursive: true })
            const cards = boards.map(cardOf).sort((left, right) => left.name.localeCompare(right.name))
            await writeFile(path.join(lineupDir, `${season}.json`), JSON.stringify({
                brandname: group.brandname,
                slug: brandSlug,
                season,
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
