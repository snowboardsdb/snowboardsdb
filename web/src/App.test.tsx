import React from "react"
import { expect, test, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import App from "./App"
import { LineupFile } from "./db/catalog"
import { useLineup, useSnowboards } from "./db/db"
import { Rider } from "./db/model"

const { boardForSeason, sameBoard, slug } = vi.hoisted(() => {
    const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    const boardForSeason = (season?: string) => ({
        brandname: "CAPiTA", season,
        name: season === "W2024_2025" ? "OLDER BOARD" : season === "W2025_2026" ? "PREVIOUS BOARD" : "CURRENT BOARD",
        riders: ["MEN"], sizes: ["150", "153W", "156"],
        imageUrl: "/board-150.png",
        imagesBySize: { "150": "/board-150.png", "153W": "/board-153W.png" },
        specs: { "150": { size: 150, wide: false }, "153W": { size: 153, wide: true } },
    })
    const sameBoard = (name: string | undefined, boardName: string) =>
        Boolean(name && (name.toLowerCase() === boardName.toLowerCase() || slug(name) === slug(boardName)))
    return { boardForSeason, sameBoard, slug }
})

vi.mock("./db/db", () => ({
    useBrands: () => [{ name: "CAPiTA" }, { name: "GNU" }, { name: "Jones" }],
    useCatalogs: () => [
        {
            brandname: "CAPiTA", slug: "capita", latest: "W2026_2027", updated: "2026-10-08",
            seasons: ["W2024_2025", "W2025_2026", "W2026_2027"], count: 3,
            sample: { brandname: "CAPiTA", season: "W2026_2027", name: "THE MATRIARCH", slug: "the-matriarch", imageUrl: "/the-matriarch.png" },
            updates: [
                { season: "W2026_2027", updated: "2026-10-08", sample: { brandname: "CAPiTA", season: "W2026_2027", name: "THE MATRIARCH", slug: "the-matriarch", imageUrl: "/the-matriarch.png" } },
                { season: "W2025_2026", updated: "2026-10-09", sample: { brandname: "CAPiTA", season: "W2025_2026", name: "DARK HORSE", slug: "dark-horse", imageUrl: "/dark-horse.png" } },
                { season: "W2024_2025", updated: "2026-10-09", sample: { brandname: "CAPiTA", season: "W2024_2025", name: "AERONAUT", slug: "aeronaut", imageUrl: "/aeronaut.png" } },
            ],
            spotlight: [
                { brandname: "CAPiTA", season: "W2026_2027", name: "THE MATRIARCH", slug: "the-matriarch", imageUrl: "/the-matriarch.png" },
                { brandname: "CAPiTA", season: "W2026_2027", name: "MIA BROOKES PRO", slug: "mia-brookes-pro", imageUrl: "/mia-brookes-pro.png" },
                { brandname: "CAPiTA", season: "W2026_2027", name: "SIDEWINDER", slug: "sidewinder", imageUrl: "/sidewinder.png" },
            ],
        },
        {
            brandname: "Jones", slug: "jones", latest: "W2026_2027", updated: "2026-12-01", seasons: ["W2026_2027"], count: 1,
            sample: { brandname: "Jones", season: "W2026_2027", name: "", slug: "jones-sample" },
            updates: [
                { season: "W2026_2027", updated: "2026-12-01", sample: { brandname: "Jones", season: "W2026_2027", name: "", slug: "jones-sample" } },
            ],
        },
        {
            brandname: "GNU", slug: "gnu", latest: "W2024_2025", updated: "2026-10-06", seasons: ["W2024_2025"], count: 1,
            sample: { brandname: "GNU", season: "W2024_2025", name: "", slug: "gnu-sample" },
            updates: [
                { season: "W2024_2025", updated: "2026-10-06", sample: { brandname: "GNU", season: "W2024_2025", name: "", slug: "gnu-sample" } },
            ],
        },
    ],
    useLineup: vi.fn(() => ({
        boards: [
            { riders: ["MEN"] },
            { riders: ["WOMEN"] },
            { riders: ["YOUTH"] },
        ],
    })),
    useSnowboards: vi.fn(({ season }: { season?: string }) => [boardForSeason(season)]),
    useSeasons: () => ["W2024_2025", "W2025_2026", "W2026_2027"],
    useSnowboard: (brand: string | undefined, season: string | undefined, name: string | undefined) => {
        if (slug(name ?? "") === "no-specs") return {
            brandname: "Lib Tech", season, name: "No Specs", riders: ["MEN"], sizes: ["154", "157"], specs: null,
        }
        if (brand && slug(brand) !== "capita") return null
        const board = boardForSeason(season)
        return sameBoard(name, board.name) ? board : null
    },
}))

test("switches the displayed boards when selecting another season", async () => {
    window.location.hash = "#/CAPiTA/W2026_2027"
    render(<App />)

    expect(screen.getByText("CURRENT BOARD")).toBeInTheDocument()
    await waitFor(() => expect(document.title).toBe("CAPiTA 26/27 · Snowboards Archive"))
    expect(screen.getByRole("link", { name: "26/27" })).toHaveAttribute("aria-current", "page")
    expect(screen.getByRole("link", { name: "26/27" })).toHaveStyle({ textDecoration: "none" })
    expect(within(screen.getByRole("group", { name: "Seasons" })).getAllByRole("link").map(link => link.textContent))
        .toEqual(["26/27", "25/26", "24/25"])
    fireEvent.click(screen.getByRole("link", { name: "25/26" }))

    expect(screen.getByText("PREVIOUS BOARD")).toBeInTheDocument()
    expect(document.title).toBe("CAPiTA 25/26 · Snowboards Archive")
    expect(screen.queryByText("CURRENT BOARD")).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "25/26" })).toHaveAttribute("aria-current", "page")

    fireEvent.click(screen.getByRole("link", { name: "24/25" }))
    expect(screen.getByText("OLDER BOARD")).toBeInTheDocument()
    expect(screen.queryByText("PREVIOUS BOARD")).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "24/25" })).toHaveAttribute("aria-current", "page")

    fireEvent.click(screen.getByRole("link", { name: "26/27" }))
    expect(screen.getByText("CURRENT BOARD")).toBeInTheDocument()
    expect(screen.queryByText("OLDER BOARD")).not.toBeInTheDocument()
})

test("opens specifications and returns focus to the board after closing", async () => {
    window.location.hash = "#/CAPiTA/W2026_2027"
    render(<App />)

    const board = screen.getByRole("link", { name: "CURRENT BOARD" })
    board.focus()
    fireEvent.click(board)
    expect(window.location.hash).toBe("#/capita/W2026_2027/current-board")
    await screen.findByRole("dialog", { name: "CAPiTA CURRENT BOARD" })

    expect(screen.getByRole("columnheader", { name: "Effective edge (mm)" })).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    await waitFor(() => expect(board).toHaveFocus())
})

test("selects a size from the sheet and resets a scrolled table", async () => {
    window.location.hash = "#/capita/W2026_2027/current%20board"
    render(<App />)
    const viewport = await screen.findByRole("region", { name: "Snowboard details" })
    expect(screen.getByRole("heading", { name: "CAPiTA CURRENT BOARD" })).toBeInTheDocument()
    expect(within(viewport).getByText("2026–2027")).toBeInTheDocument()
    expect(screen.queryByRole("tab")).not.toBeInTheDocument()
    expect(viewport).toHaveStyle({ flex: "1 1" })
    expect(within(viewport).getByRole("img")).toBeInTheDocument()
    expect(within(viewport).getByRole("columnheader", { name: "Size" })).toHaveStyle({ position: "sticky" })
    expect(within(viewport).getByRole("rowheader", { name: "150" })).toHaveStyle({ position: "sticky" })
    const wideRow = within(viewport).getByRole("rowheader", { name: "153W" }).closest("tr")!
    fireEvent.click(within(wideRow).getAllByRole("cell")[0])
    expect(within(wideRow).getByText("153W")).toHaveAttribute("data-selected", "true")
    expect(within(viewport).getByRole("img")).toHaveAttribute("src", "/board-153W.png")
    expect(within(viewport).getByRole("button", { name: "153W" })).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(within(viewport).getByRole("button", { name: "150" }))
    expect(within(viewport).queryByRole("checkbox")).not.toBeInTheDocument()
    const regularRow = within(viewport).getByRole("rowheader", { name: "150" }).closest("tr")!
    expect(within(regularRow).getByText("150")).toHaveAttribute("data-selected", "true")
    expect(within(wideRow).getByText("153W")).toHaveAttribute("data-selected", "false")

    expect(within(viewport).queryByRole("region", { name: "Technologies" })).not.toBeInTheDocument()
    const tableScroll = within(viewport).getByRole("region", { name: "Specifications table" })
    tableScroll.scrollLeft = 200
    viewport.scrollTop = 0
    fireEvent.scroll(viewport)
    expect(tableScroll.scrollLeft).toBe(0)
})

test("lists catalogs by the date they were updated, newest first", async () => {
    window.location.hash = "#/"
    render(<App />)

    const catalogs = await screen.findByRole("region", { name: /Last Updates/ })
    expect(document.title).toBe("Snowboards Archive")
    expect(within(catalogs).getByRole("heading", { name: /Last Updates/ })).toBeInTheDocument()
    expect(within(catalogs).getByTitle("New catalogs")).toHaveTextContent("NEW")
    expect(within(catalogs).getAllByRole("link").map(link => link.getAttribute("href"))).toEqual([
        "#/jones/W2026_2027",
        "#/capita/W2024_2025",
        "#/capita/W2025_2026",
        "#/capita/W2026_2027",
        "#/gnu/W2024_2025",
    ])
    expect(within(catalogs).queryByTitle("26/27 season available")).not.toBeInTheDocument()
    const shortcuts = catalogs.querySelector(".catalog-shortcuts-list") as HTMLElement
    shortcuts.scrollLeft = 80
    fireEvent.scroll(window)
    expect(shortcuts.scrollLeft).toBe(0)
    expect(screen.getByRole("link", { name: "CAPiTA" })).toHaveAttribute("href", "#/capita/W2026_2027")
    const spotlight = screen.getByRole("link", { name: "View CAPiTA lineup" })
    expect([...spotlight.querySelectorAll("img")].map(image => image.getAttribute("src"))).toEqual([
        "/the-matriarch.png",
        "/mia-brookes-pro.png",
        "/sidewinder.png",
    ])
})

test("subscribes to legacy media query listeners for the mobile board page", async () => {
    const query = { matches: true, addListener: vi.fn(), removeListener: vi.fn() }
    vi.stubGlobal("matchMedia", () => query)
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {})
    window.history.replaceState(null, "", "#/capita/W2026_2027/current%20board")

    try {
        const { unmount } = render(<App />)
        await screen.findByRole("main", { name: "CAPiTA CURRENT BOARD" })
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
        expect(screen.queryByRole("link", { name: "CURRENT BOARD" })).not.toBeInTheDocument()
        expect(query.addListener).toHaveBeenCalledWith(expect.any(Function))
        unmount()
        expect(query.removeListener).toHaveBeenCalledWith(query.addListener.mock.calls[0][0])
    } finally {
        scrollTo.mockRestore()
        vi.unstubAllGlobals()
    }
})

test("returns to the catalog's scroll position and focus from a mobile board page", async () => {
    vi.stubGlobal("matchMedia", () => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }))
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {})
    const scrollY = vi.spyOn(window, "scrollY", "get").mockReturnValue(480)
    window.history.replaceState(null, "", "#/capita/W2026_2027")

    try {
        render(<App />)
        const board = screen.getByRole("link", { name: "CURRENT BOARD" })
        board.focus()
        scrollTo.mockClear()
        fireEvent.click(board)

        const page = await screen.findByRole("main", { name: "CAPiTA CURRENT BOARD" })
        expect(page).toHaveFocus()
        expect(board).not.toBeVisible()
        expect(scrollTo).toHaveBeenLastCalledWith(0, 0)
        expect(within(page).getByRole("heading", { level: 1 })).toHaveTextContent("CAPiTA CURRENT BOARD")

        fireEvent.click(within(page).getByRole("button", { name: "Close" }))
        await waitFor(() => expect(board).toHaveFocus())
        expect(scrollTo).toHaveBeenLastCalledWith(0, 480)
    } finally {
        scrollY.mockRestore()
        scrollTo.mockRestore()
        vi.unstubAllGlobals()
    }
})

test("handles pulls at either edge of a mobile board page after scrolling", async () => {
    vi.stubGlobal("matchMedia", () => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }))
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {})
    const scrollY = vi.spyOn(window, "scrollY", "get").mockReturnValue(0)
    const scrollHeight = vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(1000)
    const clientHeight = vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(700)
    window.history.replaceState(null, "", "#/capita/W2026_2027/current-board")

    try {
        render(<App />)
        const page = await screen.findByRole("main", { name: "CAPiTA CURRENT BOARD" })
        const details = within(page).getByRole("region", { name: "Snowboard details" })
        const touch = (clientX: number, clientY: number) => ({ touches: [{ clientX, clientY }] })
        fireEvent.touchStart(details, touch(100, 180))
        expect(fireEvent.touchMove(details, touch(101, 225))).toBe(false)
        expect(page).toHaveAttribute("data-pulling")
        expect(page.style.getPropertyValue("--board-pull-transform")).toMatch(/^translateY\([1-9]/)

        fireEvent.touchCancel(details)
        expect(page).not.toHaveAttribute("data-pulling")
        expect(page.style.getPropertyValue("--board-pull-transform")).toBe("")

        fireEvent.touchStart(details, touch(100, 180))
        expect(fireEvent.touchMove(details, touch(146, 182))).toBe(true)
        scrollY.mockReturnValue(120)
        fireEvent.touchStart(details, touch(100, 180))
        expect(fireEvent.touchMove(details, touch(100, 225))).toBe(true)
        scrollY.mockReturnValue(0.5)
        expect(fireEvent.touchMove(details, { ...touch(100, 260), cancelable: false })).toBe(true)
        expect(fireEvent.touchMove(details, touch(100, 275))).toBe(false)
        expect(page).toHaveAttribute("data-pulling")
        fireEvent.touchEnd(details)

        scrollY.mockReturnValue(300)
        fireEvent.touchStart(details, touch(100, 500))
        expect(fireEvent.touchMove(details, touch(100, 440))).toBe(false)
        expect(page.style.getPropertyValue("--board-pull-transform")).toMatch(/^translateY\(-[1-9]/)
        fireEvent.touchEnd(details)
        expect(page).not.toHaveAttribute("data-pulling")
    } finally {
        clientHeight.mockRestore()
        scrollHeight.mockRestore()
        scrollY.mockRestore()
        scrollTo.mockRestore()
        vi.unstubAllGlobals()
    }
})

test("mounts the mobile home page in Strict Mode when scrollTo returns a promise", async () => {
    vi.stubGlobal("matchMedia", () => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }))
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => Promise.resolve())
    window.history.replaceState(null, "", "#/")

    try {
        render(<React.StrictMode><App /></React.StrictMode>)
        const catalogs = await screen.findByRole("region", { name: /Last Updates/ })
        expect(within(catalogs).getAllByRole("link", { name: /CAPiTA/ }).length).toBeGreaterThan(0)
        expect(scrollTo).toHaveBeenCalledWith(0, 0)
    } finally {
        scrollTo.mockRestore()
        vi.unstubAllGlobals()
    }
})

test("toggles rider filters off and clears the query filter", () => {
    window.location.hash = "#/CAPiTA/W2026_2027"
    render(<App />)

    const men = screen.getByRole("button", { name: "MEN" })
    const women = screen.getByRole("button", { name: "WOMEN" })
    expect(men).toHaveAttribute("aria-pressed", "false")

    fireEvent.click(men)
    expect(men).toHaveAttribute("aria-pressed", "true")
    expect(useSnowboards).toHaveBeenLastCalledWith(expect.anything(), { riders: ["MEN"] }, expect.anything())

    fireEvent.click(women)
    expect(men).toHaveAttribute("aria-pressed", "false")
    expect(women).toHaveAttribute("aria-pressed", "true")

    fireEvent.click(women)
    expect(women).toHaveAttribute("aria-pressed", "false")
    expect(useSnowboards).toHaveBeenLastCalledWith(expect.anything(), { riders: undefined }, expect.anything())
})

test("hides rider filters the season does not include", () => {
    vi.mocked(useLineup).mockReturnValue({
        boards: [{ riders: [Rider.WOMEN] }, { riders: [Rider.YOUTH] }],
    } as LineupFile)
    window.location.hash = "#/roxy/W2022_2023"
    try {
        render(<App />)
        expect(screen.queryByRole("button", { name: "MEN" })).not.toBeInTheDocument()
        expect(screen.getByRole("button", { name: "WOMEN" })).toBeInTheDocument()
        expect(screen.getByRole("button", { name: "YOUTH" })).toBeInTheDocument()
    } finally {
        vi.mocked(useLineup).mockReturnValue({
            boards: [{ riders: [Rider.MEN] }, { riders: [Rider.WOMEN] }, { riders: [Rider.YOUTH] }],
        } as LineupFile)
    }
})

test("returns to the index from the header title", async () => {
    window.location.hash = "#/CAPiTA/W2026_2027"
    render(<App />)

    const title = screen.getByRole("link", { name: "Snowboards Archive" })
    expect(title).not.toHaveAttribute("aria-current")
    fireEvent.click(title)
    expect(window.location.hash).toBe("#/")
    await waitFor(() => expect(screen.getByRole("heading", { name: "Snowboards Archive" })).toBeInTheDocument())
    expect(screen.getByRole("link", { name: "Snowboards Archive" })).toHaveAttribute("aria-current", "page")
    expect(document.title).toBe("Snowboards Archive")
})

test("returns to the brands page using the back button", async () => {
    window.location.hash = "#/CAPiTA/W2026_2027"
    HTMLElement.prototype.scrollIntoView = () => {}
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, "scrollIntoView")
    try {
        render(<App />)

        fireEvent.click(screen.getByRole("link", { name: "Index A–Z" }))
        expect(window.location.hash).toBe("#/#index")
        const index = await screen.findByRole("heading", { name: "Index" })
        expect(index).toHaveAttribute("id", "index")
        expect(scrollIntoView.mock.instances).toContain(index)
        expect(document.title).toBe("Snowboards Archive")
    } finally {
        scrollIntoView.mockRestore()
        Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView")
    }
})


test("opens a shared board URL over its season catalog and closes into that catalog", async () => {
    window.history.replaceState(null, "", "#/capita/W2025_2026/previous%20board")
    render(<App />)
    await screen.findByRole("dialog", { name: "CAPiTA PREVIOUS BOARD" })
    expect(screen.getByRole("link", { name: "25/26", hidden: true })).toHaveAttribute("aria-current", "page")
    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    await waitFor(() => expect(window.location.hash).toBe("#/capita/W2025_2026"))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
})

test("preserves the catalog filter and supports browser back and forward", async () => {
    window.history.replaceState(null, "", "#/CAPiTA/W2026_2027")
    render(<App />)
    fireEvent.click(screen.getByRole("button", { name: "MEN" }))
    fireEvent.click(screen.getByRole("link", { name: "CURRENT BOARD" }))
    await screen.findByRole("dialog", { name: "CAPiTA CURRENT BOARD" })
    window.history.back()
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(screen.getByRole("button", { name: "MEN" })).toHaveAttribute("aria-pressed", "true")
    window.history.forward()
    await screen.findByRole("dialog", { name: "CAPiTA CURRENT BOARD" })
})

test("opens the chosen card size and switches images, including after an image error", async () => {
    window.history.replaceState(null, "", "#/CAPiTA/W2026_2027")
    render(<App />)
    fireEvent.click(screen.getByRole("button", { name: "Open CURRENT BOARD, size 153W" }))
    const dialog = await screen.findByRole("dialog", { name: "CAPiTA CURRENT BOARD" })
    expect(await within(dialog).findByRole("img")).toHaveAttribute("src", "/board-153W.png")
    fireEvent.error(within(dialog).getByRole("img"))
    fireEvent.click(within(dialog).getByRole("button", { name: "150" }))
    expect(within(dialog).getByRole("img")).toHaveAttribute("src", "/board-150.png")
    expect(within(dialog).getByRole("button", { name: "150" })).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(within(dialog).getByRole("button", { name: "156" }))
    expect(within(dialog).queryByRole("img")).not.toBeInTheDocument()
    expect(within(dialog).getByText("Image unavailable for this size")).toBeInTheDocument()
})

test("opens a board that has no specs", async () => {
    window.history.replaceState(null, "", "#/lib-tech/W2022_2023/no-specs")
    render(<App />)
    const dialog = await screen.findByRole("dialog", { name: "Lib Tech No Specs" })
    expect(within(dialog).getByText("2022–2023")).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "154" })).toBeInTheDocument()
    expect(within(dialog).queryByRole("region", { name: "Specifications" })).not.toBeInTheDocument()
})

test("handles a missing board and allows closing the modal", async () => {
    window.history.replaceState(null, "", "#/capita/W2026_2027/missing")
    render(<App />)
    await screen.findByText("Not found")
    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(window.location.hash).toBe("#/capita/W2026_2027")
})


test("resolves lowercase catalog URLs to the original brand name", async () => {
    window.history.replaceState(null, "", "#/capita/W2026_2027")
    render(<App />)
    await screen.findByRole("heading", { name: "CAPiTA" })
    expect(screen.getByRole("link", { name: "CURRENT BOARD" })).toHaveAttribute("href", "#/capita/W2026_2027/current-board")
    expect(useSnowboards).toHaveBeenCalledWith(
        { slug: "capita", season: "W2026_2027" }, {}, expect.anything()
    )
})
