import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { expect, test } from "vitest"

import { boardUrl, lineupUrl } from "./catalog"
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

        expect(catalogs.map(catalog => catalog.slug).sort()).toEqual(["capita", "gnu", "jones", "lib-tech", "roxy"])
        expect(capita).toMatchObject({
            latest: "W2026_2027",
            seasons: ["W2024_2025", "W2025_2026", "W2026_2027"],
            count: 39,
            sample: { name: "SIDEWINDER", slug: "sidewinder" },
        })
        expect(capita?.spotlight?.map(board => board.name)).toEqual(["AERONAUT LTD", "INDOOR SURVIVAL", "D.O.A."])
        expect(jones).toMatchObject({ sample: { name: "Mind Expander 2.0" }, added: "2026-12-01" })
        expect(libTech).toMatchObject({ latest: "W2026_2027", added: "2026-12-14" })
        expect(capita?.added).toBe("2026-10-08")
        expect(catalogs.find(catalog => catalog.slug === "gnu")?.added).toBe("2026-10-06")
        expect(catalogs.find(catalog => catalog.slug === "roxy")?.added).toBe("2026-10-06")

        const lineup = JSON.parse(await readFile(path.join(outDir, "lineups/capita/W2026_2027.json"), "utf8"))
        expect(lineup.boards).toHaveLength(39)
        expect(lineup.boards.every((board: object) => !("specs" in board) && !("imagesBySize" in board))).toBe(true)
        expect(lineup.boards[0]).toHaveProperty("slug")

        const board = JSON.parse(await readFile(path.join(outDir, "boards/capita/W2026_2027/d-o-a.json"), "utf8"))
        expect(board.name).toBe("D.O.A.")
        expect(board.specs).toBeTypeOf("object")
        expect(Object.keys(board.specs).length).toBeGreaterThan(0)
    } finally {
        await rm(outDir, { recursive: true, force: true })
    }
})
