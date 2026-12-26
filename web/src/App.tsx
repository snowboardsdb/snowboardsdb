import React, { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { HashRouter, Link, LinkProps, NavLink, Routes, Route, useParams, useNavigate, useLocation, matchPath, Location} from "react-router-dom"

import { Anchor, AnchorProps, Box, Button, Grid, Grommet, Heading, Image, Layer, Main, Text, ThemeContext } from "grommet"
import { Table, TableHeader, TableRow, TableCell, TableBody, TableProps, DataTable, ColumnConfig } from "grommet"
import { normalizeColor } from "grommet/es6/utils"
import { FormClose, FormNext, FormPrevious } from "grommet-icons"

import { SizeList } from "./SizeList"
import "./App.css"
import "./Catalog.css"

import { CatalogEntry, lastUpdates, riderOptions } from "./db/catalog"
import { useBrands, useCatalogs, useLineup, useSnowboard, useSnowboards, useSeasons } from "./db/db"
import { slug } from "./db/slug"

import { Season, Brand as BrandType, Snowboard, Spec  } from "./db/model"

const mobileLayoutQuery = "(max-width: 768px)"

function subscribeToMobileLayout(onChange: () => void) {
    const query = window.matchMedia?.(mobileLayoutQuery)
    if (query?.addEventListener) {
        query.addEventListener("change", onChange)
        return () => query.removeEventListener("change", onChange)
    }

    query?.addListener?.(onChange)
    return () => query?.removeListener?.(onChange)
}

function isMobileLayout() {
    return window.matchMedia?.(mobileLayoutQuery).matches ?? false
}

function useMobileLayout() {
    return useSyncExternalStore(subscribeToMobileLayout, isMobileLayout)
}

const theme = {
    global: {
        font: {
            family: "Roboto",
            size: "18px",
            height: "20px",
        },
        focus: {
            outline: {
                size: "0"
            }
        }
    },
}

const imageBaseUrl = "https://storage.yandexcloud.net/snowboardsdb/images"

function snowboardImageUrl({ brandname, season, name, imageUrl }: {
    brandname: string, season: string, name: string, imageUrl?: string,
}): string {
    if (imageUrl) return imageUrl

    const extension = brandname === "Roxy" && season === "W2022_2023" && name === "Poppy Package" ? "png" : "jpg"
    const filename = `${brandname}_${season}_${name}.${extension}`

    return `${imageBaseUrl}/${[brandname, season, name, filename].map(encodeURIComponent).join("/")}`
}

function App() {
    return (
        <HashRouter>
            <Grommet theme={theme}>
                <AppRoutes />
            </Grommet>
        </HashRouter>
    )
}

// History state identifies the catalog to return to after viewing a board.
type BoardLocationState = { backgroundLocation?: Location, selectedSize?: string }

function boardPath({ brandname, season, name }: { brandname: string, season: string, name: string }): string {
    return `/${slug(brandname)}/${season}/${slug(name)}`
}

function handleBoardPagePull(page: HTMLElement) {
    let previousTouch: Touch | undefined
    let pullStartY = 0
    let pullDirection = 0

    const release = () => {
        previousTouch = undefined
        pullDirection = 0
        page.removeAttribute("data-pulling")
        page.style.removeProperty("--board-pull-transform")
    }

    const onStart = (event: TouchEvent) => {
        release()
        if (event.touches.length === 1) previousTouch = event.touches[0]
    }

    const onMove = (event: TouchEvent) => {
        const previous = previousTouch
        if (!previous || event.touches.length !== 1) return

        const touch = event.touches[0]
        previousTouch = touch
        if (!event.cancelable) return

        if (!pullDirection) {
            const dx = Math.abs(touch.clientX - previous.clientX)
            const dy = touch.clientY - previous.clientY
            if (!dx && !dy) return
            if (Math.abs(dy) <= dx) {
                previousTouch = undefined
                return
            }

            const scroll = window.scrollY
            const viewport = document.documentElement
            const atEdge = dy > 0
                ? scroll <= 1
                : scroll > 1 && scroll >= viewport.scrollHeight - viewport.clientHeight - 1
            if (!atEdge) return

            pullStartY = previous.clientY
            pullDirection = Math.sign(dy)
            page.setAttribute("data-pulling", "")
        }

        event.preventDefault()
        const distance = Math.max(0, (touch.clientY - pullStartY) * pullDirection)
        const offset = 72 * (1 - Math.exp(-distance / 120))
        page.style.setProperty("--board-pull-transform", `translateY(${offset * pullDirection}px)`)
    }

    page.addEventListener("touchstart", onStart, { passive: true })
    // Cancel the first downward move before Safari takes over for pull-to-refresh.
    page.addEventListener("touchmove", onMove, { passive: false })
    page.addEventListener("touchend", release)
    page.addEventListener("touchcancel", release)
    return () => {
        release()
        page.removeEventListener("touchstart", onStart)
        page.removeEventListener("touchmove", onMove)
        page.removeEventListener("touchend", release)
        page.removeEventListener("touchcancel", release)
    }
}

function AppRoutes() {
    const location = useLocation()
    const mobile = useMobileLayout()
    const state = location.state as BoardLocationState | null
    const boardMatch = matchPath("/:brand/:season/:name", location.pathname)
    const boardPage = mobile && boardMatch !== null
    const catalogRef = useRef<HTMLDivElement>(null)
    const boardPageRef = useRef<HTMLElement>(null)
    const catalogPath = boardMatch
        ? `/${encodeURIComponent(boardMatch.params.brand!)}/${encodeURIComponent(boardMatch.params.season!)}`
        : location.pathname

    useLayoutEffect(() => {
        const catalog = catalogRef.current
        const page = boardPageRef.current
        if (!boardPage || !catalog || !page) return

        const catalogScroll = window.scrollY
        const focused = document.activeElement
        const scrollRestoration = window.history.scrollRestoration
        window.history.scrollRestoration = "manual"
        catalog.hidden = true
        window.scrollTo(0, 0)
        page.focus({ preventScroll: true })
        const removePullHandlers = handleBoardPagePull(page)

        return () => {
            removePullHandlers()
            catalog.hidden = false
            window.scrollTo(0, catalogScroll)
            if (focused instanceof HTMLElement && catalog.contains(focused)) {
                focused.focus({ preventScroll: true })
            }
            window.history.scrollRestoration = scrollRestoration
        }
    }, [boardPage])

    return (
        <>
            <div ref={catalogRef}>
                {(!boardPage || state?.backgroundLocation) &&
                    <Routes location={boardMatch ? state?.backgroundLocation || catalogPath : location}>
                        <Route path="/" element={<Brands />} />
                        <Route path="/:brand/:season" element={<Brand />} />
                    </Routes>}
            </div>
            <Routes>
                <Route path="/:brand/:season/:name" element={<BoardView page={boardPage} pageRef={boardPageRef} />} />
                <Route path="*" element={null} />
            </Routes>
        </>
    )
}

function BoardView({ page, pageRef }: { page: boolean, pageRef: React.Ref<HTMLElement> }) {
    const { brand, season, name } = useParams()
    const location = useLocation()
    const navigate = useNavigate()
    const state = location.state as BoardLocationState | null
    const snowboard = useSnowboard(brand, season, name)

    const close = () => {
        if (state?.backgroundLocation) navigate(-1)
        else navigate(`/${slug(brand!)}/${season}`, { replace: true })
    }

    const label = snowboard ? `${snowboard.brandname} ${snowboard.name}` : "Snowboard"
    const content = snowboard ?
        <SnowboardDetails key={boardPath(snowboard)} snowboard={snowboard}
            initialSize={state?.selectedSize} onClickClose={close} page={page} /> :
        <Box className="snowboard-modal-missing" fill={!page} align="center" justify="center">
            <Button className="snowboard-modal-close" icon={<FormClose aria-hidden="true" />} aria-label="Close" onClick={close} />
            <Text>{snowboard === undefined ? "Loading snowboard…" : "Not found"}</Text>
        </Box>

    if (page) return (
        <main className="snowboard-modal snowboard-page" ref={pageRef} tabIndex={-1} aria-label={label}>
            {content}
        </main>
    )

    return (
        <Layer className="snowboard-modal" responsive={false}
            role="dialog" aria-modal="true" aria-label={label} onEsc={close} onClickOutside={close}>
            {content}
        </Layer>
    )
}

export default App

type BrandSeasons = Record<string, CatalogEntry>

const newCatalogSeasons = new Set<Season>([Season.W2025_2026, Season.W2026_2027])

function brandPath(name: string, season: Season) {
    return `/${slug(name)}/${season}`
}

function ArchiveWordmark({ heading = false }: { heading?: boolean }) {
    const title = <NavLink className="catalog-bar-title" to="/" end>Snowboards Archive</NavLink>
    return heading ? <h1 className="catalog-bar-heading">{title}</h1> : title
}

function Brands() {
    const brands = useBrands() ?? []
    const catalogs = useCatalogs()

    useEffect(() => {
        document.title = "Snowboards Archive"
    }, [])

    const groups = useMemo(() => {
        const byLetter = new Map<string, BrandType[]>()
        const numericBrands: BrandType[] = []
        for (const brand of brands) {
            if (!brand.name) continue
            if (/^\d/.test(brand.name)) {
                numericBrands.push(brand)
                continue
            }
            const letter = brand.name[0].toUpperCase()
            const group = byLetter.get(letter) ?? []
            group.push(brand)
            byLetter.set(letter, group)
        }
        if (numericBrands.length) byLetter.set("#", numericBrands)
        return [...byLetter]
    }, [brands])
    const brandSeasons = useMemo(() => {
        if (!catalogs) return undefined
        return Object.fromEntries(catalogs.map(catalog => [catalog.brandname, catalog]))
    }, [catalogs])

    return <BrandIndex groups={groups} brandSeasons={brandSeasons} />
}

function BrandIndex({ groups, brandSeasons }: {
    groups: [string, BrandType[]][],
    brandSeasons?: BrandSeasons,
}) {
    const location = useLocation()
    const shortcutsRef = useRef<HTMLUListElement>(null)
    useEffect(() => {
        const resetShortcuts = () => {
            const list = shortcutsRef.current
            if (list) list.scrollLeft = 0
        }
        window.addEventListener("scroll", resetShortcuts, { passive: true })
        if (location.hash !== "#index") window.scrollTo(0, 0)
        return () => window.removeEventListener("scroll", resetShortcuts)
    }, [location.hash])

    useEffect(() => {
        if (location.hash !== "#index") return
        document.getElementById("index")?.scrollIntoView({ block: "start" })
    }, [location.hash, groups, brandSeasons])

    const catalogs = groups.flatMap(([, brands]) => brands.flatMap(({ name }) => {
        const catalog = brandSeasons?.[name]
        return catalog ? [{ name, ...catalog }] : []
    })).sort((left, right) => {
        if (left.latest === right.latest) return left.name.localeCompare(right.name)
        return left.latest < right.latest ? 1 : -1
    })
    const latestCatalogs = lastUpdates(catalogs).slice(0, 25)
    const featured = catalogs.reduce<typeof catalogs[number] | undefined>((mostRecent, catalog) =>
        catalog.sample.name && (!mostRecent || catalog.latest > mostRecent.latest) ? catalog : mostRecent, undefined)
    const groupHeadingId = (letter: string) => `brand-index-${letter === "#" ? "numbers" : letter}`
    const jumpToHeading = (id: string) => {
        const heading = document.getElementById(id)
        heading?.focus({ preventScroll: true })
        heading?.scrollIntoView({ block: "start" })
    }

    const renderBrand = ({ name, nameImage }: BrandType) => {
        const season = brandSeasons?.[name]?.latest
        const label = name === "CAPiTA" && nameImage
            ? <img className="brand-index-mark" src={nameImage.src} alt={name} height={nameImage.height} />
            : <span>{name}</span>
        return (
            <li key={name}>
                {season ? (
                    <Link className="brand-index-row" to={brandPath(name, season)}>
                        {label}
                        <FormNext size="18px" aria-hidden="true" />
                    </Link>
                ) : <span className="brand-index-row brand-index-row--inactive">{label}</span>}
            </li>
        )
    }

    return (
        <main className="catalog catalog-home">
            <header className="catalog-bar">
                <div className="catalog-page">
                    <ArchiveWordmark heading />
                    <button type="button" aria-controls="index" onClick={() => jumpToHeading("index")}>
                        Index A–Z
                    </button>
                </div>
            </header>
            <div className="catalog-page">
                {latestCatalogs.length > 0 && (
                    <section className="catalog-shortcuts" aria-labelledby="available-catalogs">
                        <h2 id="available-catalogs">
                            Last Updates
                            {latestCatalogs.some(catalog => newCatalogSeasons.has(catalog.season)) && (
                                <TrapezoidBadge background="#e53935" title="New catalogs" style={{
                                    display: "inline-block",
                                    marginInlineStart: 2,
                                    verticalAlign: "baseline",
                                    transform: "translateY(-9px)",
                                    padding: "0 5px 0 5px",
                                }}>NEW</TrapezoidBadge>
                            )}
                        </h2>
                        <ul className="catalog-shortcuts-list" ref={shortcutsRef}>
                            {latestCatalogs.map(({ name, season, sample }) => (
                                <li key={`${name}-${season}`}>
                                    <Link to={brandPath(name, season)}>
                                        {sample.name && <Image src={snowboardImageUrl(sample)} fallback="/snowboards/blank.png" fit="contain" alt="" />}
                                        <span>{name}</span>
                                        <span className="catalog-shortcut-season">{seasonName(season)}</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
                {featured && (
                    <section className="brand-spotlight" aria-labelledby="brand-spotlight-title">
                        <Link to={brandPath(featured.name, featured.latest)} aria-label={`View ${featured.name} lineup`}>
                            <div className="brand-spotlight-copy">
                                <span className="brand-spotlight-season">{featured.latest.replace(/^W(\d{4})_(\d{4})$/, "$1–$2")}</span>
                                <h2 id="brand-spotlight-title">{featured.name}</h2>
                                <span className="catalog-primary-action">View Lineup</span>
                            </div>
                            <div className={"brand-spotlight-boards" + ((featured.spotlight?.length ?? 0) > 1 ? " brand-spotlight-boards--lineup" : "")}>
                                {(featured.spotlight?.length ? featured.spotlight : [featured.sample]).map(board => (
                                    <span key={board.name} className="brand-spotlight-board">
                                        <Image className="brand-spotlight-image" src={snowboardImageUrl(board)}
                                            fallback="/snowboards/blank.png" fit="contain" alt="" />
                                    </span>
                                ))}
                            </div>
                        </Link>
                    </section>
                )}
            </div>
            <section className="brand-index-directory" aria-labelledby="index">
                <div className="catalog-page">
                    <h2 id="index" tabIndex={-1}>Index</h2>
                    {groups.length > 0 && (
                        <nav className="brand-index-letters" aria-label="Jump to letter">
                            {groups.map(([letter]) => (
                                <button key={letter} type="button" aria-controls={groupHeadingId(letter)}
                                    aria-label={letter === "#" ? "Numbers" : undefined}
                                    onClick={() => jumpToHeading(groupHeadingId(letter))}>
                                    {letter}
                                </button>
                            ))}
                        </nav>
                    )}
                    {groups.map(([letter, brands]) => (
                        <div key={letter} className="brand-index-group">
                            <h3 id={groupHeadingId(letter)} tabIndex={-1}>{letter}</h3>
                            <ul className="brand-index-list">{brands.map(brand => renderBrand(brand))}</ul>
                        </div>
                    ))}
                    <p className="catalog-disclaimer">
                        All brands, names, and images belong to their respective rights holders. This site is for informational purposes only.
                    </p>
                </div>
            </section>
        </main>
    )
}

function TrapezoidBadge({ background, color = "white", title, children, style }: {
    background: string,
    color?: string,
    title: string,
    children: React.ReactNode,
    style?: React.CSSProperties,
}) {
    const badgeTheme = useContext(ThemeContext)

    return (
        <Text
            as="sup"
            title={title}
            size="9px"
            weight={500}
            color={color}
            style={{
                display: "block",
                transform: "translate(calc(100% + 4px), -20%)",
                padding: "0 6px 0 5px",
                background: normalizeColor(background, badgeTheme),
                lineHeight: "14px",
                fontStyle: "italic",
                letterSpacing: "0.03em",
                clipPath: "polygon(16% 0, 100% 0, 84% 100%, 0 100%)",
                ...style,
            }}
        >{children}</Text>
    )
}

function Brand() {
    const { brand: brandParam, season } = useParams()
    const brands = useBrands()
    const brandSlug = brandParam ? slug(brandParam) : undefined
    const brand = brands?.find(item => slug(item.name) === brandSlug)?.name
    const navigate = useNavigate()

    const [ filter, setFilter ] = useState<{ riders?: string[], }>({})

    const lineup = useLineup(brandSlug, season)
    const riders = useMemo(() => lineup ? riderOptions(lineup.boards) : undefined, [lineup])
    const snowboards = useSnowboards({ slug: brandSlug, season }, filter, [ brandSlug, season, filter ])

    useEffect(() => {
        const selected = filter.riders?.[0]
        if (riders && selected && !riders.includes(selected)) {
            setFilter(current => ({ ...current, riders: undefined }))
        }
    }, [filter.riders, riders])

    const seasons = useSeasons({ slug: brandSlug })
    const seasonFilters = useMemo(() => [...(seasons ?? [])].sort().reverse(), [seasons])

    useEffect(() => {
        window.scrollTo(0, 0)
    }, [brandParam, season])

    useEffect(() => {
        if (!brand || !season) return
        document.title = `${brand} ${seasonName(season as Season)} · Snowboards Archive`
    }, [brand, season])

    const location = useLocation()
    const openBoard = (snowboard: { brandname: string, season: string, name: string }, selectedSize?: string) => {
        navigate(boardPath(snowboard), { state: { backgroundLocation: location, selectedSize } })
    }

    return (
        <Main className="catalog board-list" responsive={false}>
            <header className="catalog-bar">
                <div className="catalog-page">
                    <ArchiveWordmark />
                    <Link className="catalog-back" to={{ pathname: "/", hash: "#index" }}>
                        <FormPrevious size="18px" aria-hidden="true" />
                        Index A–Z
                    </Link>
                </div>
            </header>
            <div className="catalog-page">
                {brand && <h1 className="catalog-title">{brand}</h1>}
            </div>
            <Box
                className="catalog-controls-viewport"
                role="region"
                aria-label="Seasons and riders"
            >
                <Box className="catalog-page catalog-controls" direction="column" responsive={false} flex={false}>
                    {brandSlug && Boolean(seasonFilters.length) && (
                        <Box className="catalog-filter-row" direction="row" flex={false} responsive={false} role="group" aria-label="Seasons">
                            {seasonFilters.map(val => {
                                const selected = val === season
                                return (
                                    <AnchorLink
                                        to={`/${brandSlug}/${val}`}
                                        key={val}
                                        aria-current={selected ? "page" : undefined}
                                        style={{ textDecoration: "none", flexShrink: 0 }}
                                        label={
                                            <Box className="catalog-filter-pill" responsive={false}>
                                                <Text size="small" weight="bold">{seasonName(val)}</Text>
                                            </Box>
                                        }
                                    />
                                )
                            })}
                        </Box>
                    )}
                    {riders && riders.length > 0 && (
                        <Riders
                            options={riders}
                            value={filter.riders?.[0]}
                            onChangeRiders={rider => setFilter({ ...filter, riders: rider ? [rider] : undefined })}
                        />
                    )}
                </Box>
            </Box>
            <div className="catalog-page">
                <div className="catalog-lineup-heading">
                    <h2>Lineup</h2>
                    <span>{snowboards.length} {snowboards.length === 1 ? "model" : "models"}</span>
                </div>
                <Grid className="catalog-board-grid" columns="small">
                    {snowboards && snowboards.map(
                        (snowboard, i) => {
                            const { brandname, season, name, sizes } = snowboard

                            return (
                                <Box
                                    key={`${i}-${brandname}-${season}-${name}`}
                                    className="catalog-board-card"
                                    style={{ minWidth: 0 }}
                                >
                                    <Link className="catalog-board-link" to={boardPath(snowboard)} state={{ backgroundLocation: location }}
                                        aria-label={name} style={{ textDecoration: "none", color: "inherit" }}>
                                        <span className="catalog-board-season">
                                            <TrapezoidBadge background="light-3" color="dark-2" title={`Season ${seasonName(season)}`}
                                                style={{ transform: "none", fontFamily: "Roboto, sans-serif", fontStyle: "normal", padding: "0 6px 0 7px" }}>
                                                {seasonName(season)}
                                            </TrapezoidBadge>
                                        </span>
                                        <Box className="catalog-board-content">
                                            <Box className="catalog-board-artwork" style={{ alignSelf: "center", maxWidth: "100%" }}>
                                                <Box className="catalog-board-image-frame">
                                                    <Image
                                                        fit="contain"
                                                        src={snowboardImageUrl(snowboard)}
                                                        fallback="/snowboards/blank.png"
                                                        loading="lazy"
                                                        alt=""
                                                    />
                                                </Box>
                                            </Box>
                                            <Box className="catalog-board-label"><Text as="h3">{name}</Text></Box>
                                            {i === 0 && <span className="catalog-primary-action catalog-board-action">View specs</span>}
                                        </Box>
                                    </Link>
                                    <SizeList sizes={sizes} name={name} onSelectSize={size => openBoard(snowboard, size)} />
                                </Box>
                            )
                        }
                    )}
                </Grid>
            </div>
        </Main>
    )
}

function SnowboardDetails({
    snowboard,
    onClickClose,
    initialSize,
    page,
}: {
    snowboard: Snowboard,
    initialSize?: string,
    onClickClose?: () => void,
    page: boolean,
}) {
    const { brandname, name, season, sizes, imagesBySize, tagline } = snowboard
    const specs = snowboard.specs ?? {}
    const [selectedSize, setSelectedSize] = useState(
        initialSize && sizes.includes(initialSize) ? initialSize : sizes.find(size => imagesBySize?.[size]) || sizes[0]
    )
    const documentRef = useRef<HTMLDivElement>(null)
    const tableScrollRef = useRef<HTMLDivElement>(null)
    const technologies = snowboard.technology || []
    const selectedImageUrl = imagesBySize ? imagesBySize[selectedSize] : snowboardImageUrl(snowboard)
    const onDocumentScroll = () => {
        const viewport = documentRef.current
        if (viewport && viewport.scrollTop <= 1 && tableScrollRef.current) tableScrollRef.current.scrollLeft = 0
    }
    useEffect(() => {
        if (!page) return
        const onPageScroll = () => {
            if (window.scrollY <= 1 && tableScrollRef.current) tableScrollRef.current.scrollLeft = 0
        }
        window.addEventListener("scroll", onPageScroll, { passive: true })
        return () => window.removeEventListener("scroll", onPageScroll)
    }, [page])
    const boardImage = selectedImageUrl && (
        <Image className="snowboard-modal-image" key={selectedImageUrl} fit="contain" src={selectedImageUrl}
            alt={`${brandname} ${name}${selectedSize ? `, ${selectedSize}` : ""}`} fallback="/snowboards/blank.png" />
    )
    const sizePicker = sizes.length > 0 && (
        <Box className="snowboard-modal-sizes" overflow={{ horizontal: "auto" }}
            role="region" aria-label={`Sizes for ${name}`} tabIndex={0}
            style={{ scrollbarWidth: "none", overscrollBehaviorX: "contain" }}>
            <Box className="snowboard-modal-sizes-content" direction="row" justify="start" flex={false} responsive={false}
                pad={{ vertical: "xxsmall" }}
                style={{ width: "max-content", minWidth: "100%", maxWidth: "none" }}>
                {sizes.map(size =>
                    <Button key={size} plain aria-pressed={size === selectedSize}
                        style={{ flexShrink: 0 }}
                        onClick={() => setSelectedSize(size)}>
                        <Box className="snowboard-modal-size"
                            round={{ size: "medium" }}
                            responsive={false}
                        >
                            <Text size="small" weight="bold">{size}</Text>
                        </Box>
                    </Button>
                )}
            </Box>
        </Box>
    )

    return (
        <Box className="snowboard-modal-details" flex={false}>
            <Button className="snowboard-modal-close" icon={<FormClose aria-hidden="true" />} aria-label="Close" onClick={onClickClose} />
            <Box ref={documentRef} className="snowboard-modal-document" flex={!page}
                overflow={page ? undefined : { vertical: "auto" }}
                onScroll={page ? undefined : onDocumentScroll} role="region" aria-label="Snowboard details" tabIndex={page ? undefined : 0}>
                <div className="snowboard-modal-content">
                    <Box as="section" className="snowboard-modal-overview" flex={false} aria-label="Snowboard">
                        <Box className="snowboard-modal-hero" flex={false} align="center" justify="center">
                            {selectedImageUrl ? (page ?
                                <div className="snowboard-page-artwork" key={selectedImageUrl}>
                                    {boardImage}
                                    <Image className="snowboard-modal-image snowboard-page-blurred-image"
                                        fit="contain" src={selectedImageUrl} alt="" aria-hidden="true" fallback="/snowboards/blank.png" />
                                </div> : boardImage) :
                                <Text textAlign="center">Image unavailable for this size</Text>
                            }
                        </Box>
                        <div className="snowboard-modal-identity">
                            <Heading className="snowboard-modal-title" level={page ? 1 : 3} margin="none">{brandname} {name}</Heading>
                            {tagline && <p className="snowboard-modal-tagline">{tagline}</p>}
                            <dl className="snowboard-modal-season">
                                <dt>Season</dt>
                                <dd>{season.replace(/^W(\d{4})_(\d{4})$/, "$1–$2")}</dd>
                            </dl>
                            {sizePicker && (
                                <div className="snowboard-modal-size-picker">
                                    <div className="snowboard-modal-size-label">Sizes</div>
                                    {sizePicker}
                                </div>
                            )}
                        </div>
                    </Box>
                    {Object.keys(specs).length > 0 && <Box as="section" className="snowboard-modal-section" flex={false} aria-label="Specifications">
                        <Heading className="snowboard-modal-section-title" level={page ? 2 : 4} margin={{ top: "none", bottom: "medium" }}>Specifications</Heading>
                        <Box className="snowboard-modal-table" ref={tableScrollRef} overflow={{ horizontal: "auto" }} flex={false}
                            role="region" aria-label="Specifications table" tabIndex={0}>
                            <SpecsTable specs={specs} sizes={sizes}
                                capita={brandname === "CAPiTA"} jones={brandname === "Jones" && season === Season.W2026_2027}
                                libtech={brandname === "Lib Tech" && season === Season.W2026_2027}
                                nitro={brandname === "Nitro"}
                                selectedSize={selectedSize} onSelectSize={setSelectedSize} />
                        </Box>
                    </Box>}
                    {technologies.length > 0 && <Box as="section" className="snowboard-modal-section" flex={false} aria-label="Technologies">
                        <Heading className="snowboard-modal-section-title" level={page ? 2 : 4} margin={{ top: "none", bottom: "medium" }}>Technologies</Heading>
                        {technologies.map(technology => <Text key={technology} margin={{ bottom: "small" }}>{technology.replace(/_/g, " ")}</Text>)}
                    </Box>}
                </div>
            </Box>
        </Box>
    )
}

type SpecRow = Spec & { sizeLabel: string, sizeKey: string }

function SpecsTable({ specs, sizes, capita, jones, libtech, nitro, selectedSize, onSelectSize }: {
    specs: Record<string, Spec>, sizes: string[], capita: boolean, jones: boolean, libtech: boolean, nitro: boolean,
    selectedSize: string, onSelectSize: (size: string) => void,
}) {
    const detailed = capita || jones
    const specRecord = specs ?? {}
    const hasSurface = libtech && Object.values(specRecord).some(spec => spec?.surfaceArea !== undefined)
    const columns: ColumnConfig<SpecRow>[] = [
        { property: "sizeLabel", header: "Size", primary: true, pin: true,
            render: row => <Text weight="bold" data-selected={row.sizeKey === selectedSize}>{row.sizeLabel}</Text> },
        ...(nitro ? [
            { property: "contactLength", header: "Running length (mm)" },
            { property: "sidecut", header: "Sidecut (m)" },
            { property: "noseWidth", header: "Nose (cm)" },
            { property: "tailWidth", header: "Tail (cm)" },
            { property: "waistWidth", header: "Waist (cm)" },
            { property: "stanceMin", header: "Stance (cm)", render: (row: SpecRow) =>
                row.stanceMin !== undefined && row.stanceMax !== undefined ? `${row.stanceMin}–${row.stanceMax}` : "" },
            { property: "stanceSetBack", header: "Setback (cm)" },
            { property: "flex", header: "Flex", render: (row: SpecRow) => row.flex === undefined ? "" : `${row.flex}/10` },
            { property: "weightMin", header: "Rider weight (kg)", render: (row: SpecRow) => {
                if (row.weightMin === undefined) return row.weightMax === undefined ? "" : `≤${row.weightMax}`
                if (row.weightMax === undefined) return `${row.weightMin}${row.weightMaxOpenEnded ? "+" : ""}`
                return `${row.weightMin}–${row.weightMax}`
            } },
        ] : detailed ? [
            { property: "effectiveEdge", header: "Effective edge (mm)" },
            { property: "sidecut", header: "Sidecut (m)" },
            { property: "noseWidth", header: "Nose (cm)" },
            { property: "tailWidth", header: "Tail (cm)" },
            { property: "waistWidth", header: "Waist (cm)" },
            { property: "taper", header: "Taper (mm)" },
            { property: "referenceStance", header: "Ref. stance (cm)" },
            { property: "weightMin", header: "Rider weight (kg)", render: (row: SpecRow) => (
                row.weightMin === undefined && row.weightMax === undefined
                    ? "" : `${row.weightMin ?? ""}–${row.weightMax ?? ""}${row.weightMaxOpenEnded ? "+" : ""}`
            ) },
            { property: "bootSize", header: "Boot size" },
            ...(jones ? [
                { property: "boardWeight", header: "Board weight (kg)" },
                { property: "flex", header: "Flex", render: (row: SpecRow) => row.flex === undefined ? "" : `${row.flex}/5` },
            ] : []),
        ] : [
            { property: "contactLength", header: "Contact Length" },
            { property: "sidecut", header: "Side Cut" },
            { property: "noseWidth", header: "Nose Width", render: (row: SpecRow) => row.noseWidth?.toLocaleString() },
            { property: "tailWidth", header: "Tail Width" },
            { property: "waistWidth", header: "Waist Width" },
            ...(hasSurface ? [{ property: "surfaceArea", header: "Surface (sq in)" }] : []),
            { property: "stanceMin", header: "Stance", render: (row: SpecRow) => `${row.stanceMin ?? ""}–${row.stanceMax ?? ""}` },
            { property: "stanceSetBack", header: "Set Back", render: (row: SpecRow) => setBack(row) },
            { property: "flex", header: "Flex" },
            { property: "weightMin", header: "Riders Weight", render: (row: SpecRow) => (
                row.weightMin === undefined
                    ? (row.weightMin_lbs === undefined ? "" : `${row.weightMin_lbs}+ lbs`)
                    : `${row.weightMin}+ kg`
            ) },
        ]).map(column => ({ ...column, align: "end" as const })),
    ]
    const entries = jones || nitro
        ? sizes.filter(size => specRecord[size]).map(size => [size, specRecord[size]] as const)
        : Object.entries(specRecord)
    if (!detailed && !nitro) entries.sort(([left], [right]) => left.localeCompare(right))
    const data = entries.map(([key, spec]) => ({
        ...spec, sizeKey: key, sizeLabel: key,
    }))
    const visibleColumns = jones || nitro
        ? columns.filter(column => data.some(row => row[column.property as keyof SpecRow] !== undefined
            || (nitro && column.property === "weightMin" && row.weightMax !== undefined)))
        : columns
    return (
        <DataTable className="snowboard-specs" columns={visibleColumns}
            data={data}
            onClickRow={({ datum }) => onSelectSize(datum.sizeKey)}
            primaryKey="sizeLabel" sortable={false} />
    )
}

function JonesSpecsTable({
    specs,
    ...tableProps
}: {
    specs: {[key: string]: Spec}
} & TableProps) {
    return (
        <Table {...tableProps}>
            <TableHeader>
                <TableRow>
                    <TableCell scope="col" size="xxsmall" style={{position:"sticky"}}>Size</TableCell>
                    <TableCell scope="col" align="center">Contact Length</TableCell>
                    <TableCell scope="col" align="center">Side Cut</TableCell>
                    <TableCell scope="col" align="center">Nose Width</TableCell>
                    <TableCell scope="col" align="center">Tail Width</TableCell>
                    <TableCell scope="col" align="center">Waist Width</TableCell>
                    <TableCell scope="col" align="center">Stance</TableCell>
                    <TableCell scope="col" align="center">Set Back</TableCell>
                    <TableCell scope="col" align="center">Flex</TableCell>
                    <TableCell scope="col" align="center">Riders Weight</TableCell>
                </TableRow>
            </TableHeader>
            <TableBody>
                {Object.keys(specs).sort().map(key => {
                    const {
                        size, wide, contactLength, sidecut,
                        noseWidth, tailWidth, waistWidth,
                        stanceMin, stanceMax, stanceSetBack, stanceSetBack_in,
                        flex, weightMin,
                    } = specs[key]

                    return (
                        <TableRow key={key}>
                            <TableCell style={{position:"sticky"}}><Text weight="bold">{size}{wide && "W"}</Text></TableCell>
                            <TableCell align="right">{contactLength}</TableCell>
                            <TableCell align="right">{sidecut}</TableCell>
                            <TableCell align="right">{noseWidth?.toLocaleString()}</TableCell>
                            <TableCell align="right">{tailWidth}</TableCell>
                            <TableCell align="right">{waistWidth}</TableCell>
                            <TableCell align="right">{stanceMin}&ndash;{stanceMax}</TableCell>
                            <TableCell align="right">
                                {setBack({ stanceSetBack, stanceSetBack_in })}
                            </TableCell>
                            <TableCell align="right">{flex}</TableCell>
                            <TableCell align="right">{weightMin}+ kg</TableCell>
                        </TableRow>
                    )
                })}
            </TableBody>
        </Table>
    )
}

function Riders({
    options,
    value,
    onChangeRiders,
}: {
    options: string[],
    value?: string,
    onChangeRiders?: (value: string | undefined) => void,
}) {
    return (
        <Box className="catalog-filter-row catalog-rider-filters" direction="row"
            flex={false} responsive={false} role="group" aria-label="Riders">
            {options.map(option => (
                <Button
                    key={option}
                    plain
                    aria-pressed={value === option}
                    onClick={() => onChangeRiders?.(value === option ? undefined : option)}
                >
                    {() => (
                        <Box className="catalog-filter-pill" responsive={false}>
                            <Text size="small" weight="bold">{option}</Text>
                        </Box>
                    )}
                </Button>
            ))}
        </Box>
    )
}

function setBack({ stanceSetBack, stanceSetBack_in }: { stanceSetBack?: number, stanceSetBack_in?: number }): string {
    if (!stanceSetBack && !stanceSetBack_in) {
        return "0"
    }

    const setback = []

    if (stanceSetBack) {
        setback.push(`${stanceSetBack}cm`)
    }

    if (stanceSetBack_in) {
        setback.push(`${stanceSetBack_in}″`)
    }

    return setback.join(" / ")
}

function seasonName(season: Season): string {
    return season.replace(/W\d\d(\d\d)_\d\d(\d\d)/, '$1/$2')
}

export type AnchorLinkProps = LinkProps &
  AnchorProps &
  Omit<JSX.IntrinsicElements['a'], 'color'>

const RouterAnchor = React.forwardRef<HTMLAnchorElement, LinkProps & {
    colorProp?: unknown, hasIcon?: boolean, hasLabel?: boolean, focus?: boolean,
}>(({ colorProp, hasIcon, hasLabel, focus, ...rest }, ref) => <Link ref={ref} {...rest} />)

const AnchorLink: React.FC<AnchorLinkProps> = (props) => {
    return (
        <Anchor
            as={RouterAnchor}
            {...props}
        />
    )
}
