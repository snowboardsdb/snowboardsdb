import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { expect, test } from "vitest"

import { boardUrl, lastUpdates, lineupUrl, riderOptions, withRiderFeature } from "./catalog"
import { splitCatalog } from "../../scripts/split-catalog.ts"
import { slug } from "./slug"

const sourceDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public/snowboards")

test("slug keeps letters, digits, and single hyphens", () => {
    expect(slug("Lib Tech")).toBe("lib-tech")
    expect(slug("CAPiTA")).toBe("capita")
    expect(slug("D.O.A.")).toBe("d-o-a")
    expect(slug("Mind Expander 2.0")).toBe("mind-expander-2-0")
    expect(slug("lib-tech")).toBe("lib-tech")
    expect(slug("current board")).toBe("current-board")
})

test("a season file without an updated date is rejected", async () => {
    const sourceDir = await mkdtemp(path.join(tmpdir(), "snowboards-source-"))
    const outDir = await mkdtemp(path.join(tmpdir(), "snowboards-catalog-"))
    try {
        await writeFile(path.join(sourceDir, "demo.json"), JSON.stringify([
            { brandname: "Demo", name: "One", season: "W2026_2027", riders: ["MEN"], sizes: [], specs: {} },
        ]))
        await expect(splitCatalog(sourceDir, outDir)).rejects.toThrow(/updated/)
    } finally {
        await rm(sourceDir, { recursive: true, force: true })
        await rm(outDir, { recursive: true, force: true })
    }
})

test("rider options follow the boards in a season", () => {
    expect(riderOptions([{ riders: ["WOMEN"] }, { riders: ["YOUTH"] }, { riders: ["WOMEN"] }])).toEqual(["WOMEN", "YOUTH"])
    expect(riderOptions([{ riders: ["YOUTH"] }, { riders: ["MEN", "WOMEN"] }])).toEqual(["MEN", "WOMEN", "YOUTH"])
})

test("rider feature moves the named board to the front of a filtered lineup", () => {
    const boards = [{ slug: "artemis" }, { slug: "mia-brookes-pro" }, { slug: "paradise" }]
    expect(withRiderFeature(boards, "mia-brookes-pro").map(board => board.slug)).toEqual(["mia-brookes-pro", "artemis", "paradise"])
    expect(withRiderFeature(boards, "missing")).toBe(boards)
    expect(withRiderFeature(boards)).toBe(boards)
})

test("catalog urls slugify brand and board names", () => {
    expect(lineupUrl("Lib Tech", "W2026_2027")).toBe("/snowboards/catalog/lineups/lib-tech/W2026_2027.json")
    expect(boardUrl("capita", "W2026_2027", "current board")).toBe("/snowboards/catalog/boards/capita/W2026_2027/current-board.json")
    expect(boardUrl("lib-tech", "W2022_2023", "banana-blaster")).toBe("/snowboards/catalog/boards/lib-tech/W2022_2023/banana-blaster.json")
})

test("splits source files into an index, lineups without specs, and one file per board", async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), "snowboards-catalog-"))
    try {
        const catalogs = await splitCatalog(sourceDir, outDir)
        const capita = catalogs.find(catalog => catalog.slug === "capita")
        const jones = catalogs.find(catalog => catalog.slug === "jones")
        const libTech = catalogs.find(catalog => catalog.slug === "lib-tech")

        expect(catalogs.map(catalog => catalog.slug).sort()).toEqual(["capita", "gnu", "jones", "lib-tech", "nitro", "roxy"])
        expect(capita).toMatchObject({
            latest: "W2026_2027",
            seasons: ["W2024_2025", "W2025_2026", "W2026_2027"],
            count: 40,
            sample: { name: "THE MATRIARCH", slug: "the-matriarch" },
        })
        expect(capita?.spotlight?.map(board => board.name)).toEqual(["THE MATRIARCH", "MIA BROOKES PRO", "SIDEWINDER"])
        expect(jones).toMatchObject({ sample: { name: "TwinCraft" }, updated: "2026-12-01" })
        expect(libTech).toMatchObject({ latest: "W2026_2027", updated: "2026-12-14", sample: { name: "Apex Orca II" } })
        expect(capita?.updated).toBe("2026-12-26")
        expect(catalogs.find(catalog => catalog.slug === "gnu")).toMatchObject({
            latest: "W2026_2027",
            count: 25,
            updated: "2026-12-15",
            sample: { name: "S Corp", slug: "s-corp" },
        })
        expect(catalogs.find(catalog => catalog.slug === "roxy")?.updated).toBe("2026-10-06")
        expect(catalogs.find(catalog => catalog.slug === "nitro")).toMatchObject({
            latest: "W2026_2027",
            count: 57,
            updated: "2026-12-26",
            sample: { name: "Team", slug: "team" },
        })
        const updates = lastUpdates(catalogs)
        const nitroUpdate = updates.findIndex(item => item.name === "Nitro")
        expect(nitroUpdate).toBeGreaterThanOrEqual(0)
        expect(nitroUpdate).toBeLessThan(updates.findIndex(item => item.name === "Gnu"))
        expect(updates.filter(item => item.name !== "Nitro").map(item => `${item.name} ${item.season}`)).toEqual([
            "CAPiTA W2026_2027",
            "Gnu W2026_2027",
            "Lib Tech W2026_2027",
            "Jones W2026_2027",
            "CAPiTA W2024_2025",
            "CAPiTA W2025_2026",
            "Gnu W2022_2023",
            "Jones W2022_2023",
            "Lib Tech W2022_2023",
            "Roxy W2022_2023",
        ])
        const roxy = JSON.parse(await readFile(path.join(outDir, "lineups/roxy/W2022_2023.json"), "utf8"))
        expect(roxy.boards.find((board: { name: string }) => board.name === "Poppy Package")?.riders).toEqual(["YOUTH"])
        expect(riderOptions(roxy.boards)).toEqual(["WOMEN", "YOUTH"])

        const lineup = JSON.parse(await readFile(path.join(outDir, "lineups/capita/W2026_2027.json"), "utf8"))
        expect(lineup.boards).toHaveLength(40)
        expect(lineup.boards.every((board: object) => !("specs" in board) && !("imagesBySize" in board))).toBe(true)
        expect(lineup.boards[0].name).toBe("THE MATRIARCH")
        expect(lineup.features).toEqual({ WOMEN: "mia-brookes-pro", YOUTH: "youth-brigade" })
        const capitaRest = lineup.boards.slice(1).map((board: { name: string }) => board.name)
        expect(capitaRest).toEqual([...capitaRest].sort((left, right) => left.localeCompare(right)))

        const capita25 = JSON.parse(await readFile(path.join(outDir, "lineups/capita/W2024_2025.json"), "utf8"))
        expect(capita25.boards[0].name).toBe("AERONAUT")
        expect(capita25.features).toEqual({ MEN: "aeronaut", WOMEN: "paradise", YOUTH: "children-of-the-gnar" })

        const capita26 = JSON.parse(await readFile(path.join(outDir, "lineups/capita/W2025_2026.json"), "utf8"))
        expect(capita26.boards[0].name).toBe("DARK HORSE")
        expect(capita26.features).toEqual({ MEN: "dark-horse", WOMEN: "birds-of-a-feather", YOUTH: "children-of-the-gnar" })

        const jones23 = JSON.parse(await readFile(path.join(outDir, "lineups/jones/W2022_2023.json"), "utf8"))
        expect(jones23.boards[0].name).toBe("Tweaker")
        expect(jones23.features).toEqual({ MEN: "tweaker", WOMEN: "airheart-2-0", YOUTH: "ultra-prodigy" })

        const jonesLineup = JSON.parse(await readFile(path.join(outDir, "lineups/jones/W2026_2027.json"), "utf8"))
        expect(jonesLineup.boards[0].name).toBe("TwinCraft")
        expect(jonesLineup.features).toEqual({ MEN: "twincraft", WOMEN: "women-s-tweaker-2-0", YOUTH: "flagship-junior" })

        const nitroLineup = JSON.parse(await readFile(path.join(outDir, "lineups/nitro/W2026_2027.json"), "utf8"))
        expect(nitroLineup.features).toEqual({ MEN: "team", WOMEN: "fate-pro", YOUTH: "future-team-pro-mk" })
        expect(nitroLineup.boards.filter((board: { type: string }) => board.type === "SPLITBOARD")).toHaveLength(5)

        const lib23 = JSON.parse(await readFile(path.join(outDir, "lineups/lib-tech/W2022_2023.json"), "utf8"))
        expect(lib23.boards[0].name).toBe("Jamie Lynn '96")
        expect(lib23.features).toEqual({ MEN: "jamie-lynn-96", WOMEN: "no-43", YOUTH: "t-ripper" })

        const libLineup = JSON.parse(await readFile(path.join(outDir, "lineups/lib-tech/W2026_2027.json"), "utf8"))
        expect(libLineup.boards[0].name).toBe("Apex Orca II")
        expect(libLineup.features).toEqual({ MEN: "apex-orca-ii", WOMEN: "dynamiss", YOUTH: "off-ramp-s" })

        const gnu23 = JSON.parse(await readFile(path.join(outDir, "lineups/gnu/W2022_2023.json"), "utf8"))
        expect(gnu23.boards[0].name).toBe("4x4")
        expect(gnu23.features).toEqual({ MEN: "4x4", WOMEN: "ladies-choice", YOUTH: "young-money" })

        const gnuLineup = JSON.parse(await readFile(path.join(outDir, "lineups/gnu/W2026_2027.json"), "utf8"))
        expect(gnuLineup.boards[0].name).toBe("S Corp")
        expect(gnuLineup.features).toEqual({ MEN: "s-corp", WOMEN: "pepper", YOUTH: "money-s" })

        const board = JSON.parse(await readFile(path.join(outDir, "boards/capita/W2026_2027/d-o-a.json"), "utf8"))
        expect(board.name).toBe("D.O.A.")
        expect(board.tagline).toBe("Resort / True Twin / Hybrid Camber")
        expect(board.specs).toBeTypeOf("object")
        expect(Object.keys(board.specs).length).toBeGreaterThan(0)
    } finally {
        await rm(outDir, { recursive: true, force: true })
    }
})
