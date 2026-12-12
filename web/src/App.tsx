import React, { useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { HashRouter, Link, LinkProps, Routes, Route, useParams, useNavigate, useLocation, matchPath, Location} from "react-router-dom"

import { Anchor, AnchorProps, Box, Button, Grid, Grommet, Heading, Image, Layer, Main, Stack, Tab, Tabs, Text, ThemeContext } from "grommet"
import { Table, TableHeader, TableRow, TableCell, TableBody, TableProps, DataTable, ColumnConfig } from "grommet"
import { normalizeColor } from "grommet/es6/utils"
import { FormClose, FormNext, FormPrevious, LinkPrevious } from "grommet-icons"

import { SizeList } from "./SizeList"
import "./App.css"
import "./Catalog.css"

import { useLiveQuery } from "dexie-react-hooks"
import { db as dexsnowboards, useSnowboards, useSeasons } from "./db/db"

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

function snowboardImageUrl({ brandname, season, name, imageUrl }: Snowboard): string {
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

// The URL identifies the board; history state keeps the page underneath it.
type BoardLocationState = { backgroundLocation?: Location, selectedSize?: string }

function boardPath({ brandname, season, name }: Snowboard): string {
    return `/${[brandname.toLowerCase(), season, name.toLowerCase()].map(encodeURIComponent).join("/")}`
}

function AppRoutes() {
    const location = useLocation()
    const state = location.state as BoardLocationState | null
    const boardMatch = matchPath("/:brand/:season/:name", location.pathname)
    const catalogPath = boardMatch
        ? `/${encodeURIComponent(boardMatch.params.brand!)}/${encodeURIComponent(boardMatch.params.season!)}`
        : location.pathname

    return (
        <>
            <Routes location={boardMatch ? state?.backgroundLocation || catalogPath : location}>
                <Route path="/" element={<Brands />} />
                <Route path="/:brand/:season" element={<Brand />} />
            </Routes>
            <Routes>
                <Route path="/:brand/:season/:name" element={<BoardModal />} />
                <Route path="*" element={null} />
            </Routes>
        </>
    )
}

function BoardModal() {
    const { brand, season, name } = useParams()
    const location = useLocation()
    const navigate = useNavigate()
    const mobile = useMobileLayout()
    const state = location.state as BoardLocationState | null
    const snowboard = useLiveQuery(() =>
        dexsnowboards.snowboards.where({ season })
            .filter(board => board.brandname.toLowerCase() === brand?.toLowerCase() && board.name.toLowerCase() === name?.toLowerCase()).first().then(board => board || null),
        [brand, season, name]
    )
    const close = () => {
        if (state?.backgroundLocation) navigate(-1)
        else navigate(`/${encodeURIComponent(brand!)}/${encodeURIComponent(season!)}`, { replace: true })
    }

    return (
        <Layer className={mobile ? "snowboard-modal snowboard-modal--mobile" : "snowboard-modal"}
            position={mobile ? "bottom" : "center"} full={mobile ? "horizontal" : false} responsive={false}
            role="dialog" aria-modal="true" aria-label={snowboard ? `${snowboard.brandname} ${snowboard.name}` : "Snowboard"}
            onEsc={close} onClickOutside={close}>
            {snowboard ?
                <SnowboardDetails key={boardPath(snowboard)} snowboard={snowboard} mobile={mobile}
                    initialSize={state?.selectedSize} onClickClose={close} /> :
                <Box pad="medium" gap="medium">
                    <Text>{snowboard === undefined ? "Loading snowboard…" : "Snowboard not found"}</Text>
                    <Button label="Close" onClick={close} />
                </Box>
            }
        </Layer>
    )
}

export default App

type BrandSeasons = Record<string, { latest: Season, sample: Snowboard }>

const newCatalogSeasons = new Set<Season>([Season.W2025_2026, Season.W2026_2027])

function brandPath(name: string, season: Season) {
    return `/${encodeURIComponent(name.toLowerCase())}/${season}`
}

function Brands() {
    const mobile = useMobileLayout()
    const [brands, setBrands] = useState<BrandType[]>([])
    const brandnames = useLiveQuery(() => dexsnowboards.brands.toArray())
    useEffect(() => {
        if (brandnames) setBrands(brandnames)
    }, [brandnames])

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
    const brandSeasons = useLiveQuery(async () => {
        const snowboards = await dexsnowboards.snowboards.toArray()
        return snowboards.reduce((seasons, snowboard) => {
            const current = seasons[snowboard.brandname]
            const newerSeason = !current || current.latest < snowboard.season
            seasons[snowboard.brandname] = {
                latest: newerSeason ? snowboard.season : current.latest,
                sample: newerSeason ? snowboard : current.sample,
            }
            return seasons
        }, {} as BrandSeasons)
    })

    if (mobile) return <MobileBrandIndex groups={groups} brandSeasons={brandSeasons} />

    const renderBrand = ({ name, nameImage, logo }: BrandType) => {
        const catalog = brandSeasons?.[name]
        const label = nameImage ?
            <img src={nameImage.src} alt={name} style={{ height: `${nameImage.height}px`, width: "auto" }} /> :
            name

        return (
            <Box key={name} direction="row" align="center" gap="xsmall" height="28px">
                {logo &&
                    <img src={logo.src} alt="" style={{ height: `${logo.height}px`, width: "auto" }} />
                }
                <Stack anchor="top-right" interactiveChild="first">
                    {catalog ?
                        <AnchorLink to={brandPath(name, catalog.latest)} size="large">{label}</AnchorLink> :
                        nameImage ? label : <Text size="large" color="dark-3">{label}</Text>
                    }
                    {catalog && newCatalogSeasons.has(catalog.latest) && <NewSeasonBadge season={catalog.latest} />}
                </Stack>
            </Box>
        )
    }

    return (
        <Main pad="medium" responsive={false}>
            <Box direction="row" height="xxsmall" margin={{ bottom: "24px" }} pad={{ horizontal: "large" }} responsive={false}>
                <Heading level={3} alignSelf="center" margin={{ vertical: "none" }} responsive={false}>
                    <AnchorLink to="/">Snowboards</AnchorLink>
                </Heading>
            </Box>

            <Grid gap="large" columns="medium">
                {groups.map(([letter, group]) => (
                    <Grid key={letter} columns={["xxsmall", "medium"]}>
                        <Box width="xxsmall">
                            <Text weight="bold" size="large" color="dark-6">{letter}</Text>
                        </Box>
                        <Grid gap="small" alignContent="start">
                            {group.map(renderBrand)}
                        </Grid>
                    </Grid>
                ))}
            </Grid>
        </Main>
    )
}

function MobileBrandIndex({ groups, brandSeasons }: {
    groups: [string, BrandType[]][],
    brandSeasons?: BrandSeasons,
}) {
    useEffect(() => {
        window.scrollTo(0, 0)
    }, [])

    const catalogs = groups.flatMap(([, brands]) => brands.flatMap(({ name }) => {
        const catalog = brandSeasons?.[name]
        return catalog ? [{ name, ...catalog }] : []
    }))
    const featured = catalogs.reduce<typeof catalogs[number] | undefined>((mostRecent, catalog) =>
        catalog.sample.name && (!mostRecent || catalog.latest > mostRecent.latest) ? catalog : mostRecent, undefined)
    const groupHeadingId = (letter: string) => `brand-index-${letter === "#" ? "numbers" : letter}`
    const jumpToHeading = (id: string) => {
        const heading = document.getElementById(id)
        heading?.focus({ preventScroll: true })
        heading?.scrollIntoView({ block: "start" })
    }

    const renderBrand = ({ name }: BrandType) => {
        const season = brandSeasons?.[name]?.latest
        return (
            <li key={name}>
                {season ? (
                    <Link className="brand-index-row" to={brandPath(name, season)}>
                        <span>{name}</span>
                        <FormNext size="18px" aria-hidden="true" />
                    </Link>
                ) : <span className="brand-index-row brand-index-row--inactive">{name}</span>}
            </li>
        )
    }

    return (
        <main className="mobile-catalog mobile-brand-index">
            <header className="mobile-catalog-bar">
                <span>Snowboards DB</span>
                <button type="button" aria-controls="brand-index-title" onClick={() => jumpToHeading("brand-index-title")}>
                    Brands A–Z
                </button>
            </header>
            <h1 className="mobile-catalog-title">Snowboards</h1>
            {catalogs.length > 0 && (
                <section className="catalog-shortcuts" aria-labelledby="available-catalogs">
                    <h2 id="available-catalogs">Catalogs</h2>
                    <ul className="catalog-shortcuts-list">
                        {catalogs.map(({ name, latest, sample }) => (
                            <li key={name}>
                                <Link to={brandPath(name, latest)}>
                                    {sample.name && <Image src={snowboardImageUrl(sample)} fallback="/snowboards/blank.png" fit="contain" alt="" />}
                                    <span>{name}</span>
                                    <span className="catalog-shortcut-season">
                                        {seasonName(latest)}
                                        {newCatalogSeasons.has(latest) && <NewSeasonBadge season={latest} inline />}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            {featured && (
                <section className="brand-spotlight" aria-labelledby="brand-spotlight-title">
                    <Link to={brandPath(featured.name, featured.latest)} aria-label={`View ${featured.name} lineup`}>
                        <span className="brand-spotlight-season">{featured.latest.replace(/^W(\d{4})_(\d{4})$/, "$1–$2")}</span>
                        <h2 id="brand-spotlight-title">{featured.name}</h2>
                        <span className="catalog-primary-action">View lineup</span>
                        <Image className="brand-spotlight-image" src={snowboardImageUrl(featured.sample)}
                            fallback="/snowboards/blank.png" fit="contain" alt="" />
                    </Link>
                </section>
            )}
            <section className="brand-index-directory" aria-labelledby="brand-index-title">
                <h2 id="brand-index-title" tabIndex={-1}>Brand index</h2>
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
            </section>
        </main>
    )
}

function NewSeasonBadge({ season, inline = false }: { season: Season, inline?: boolean }) {
    return (
        <TrapezoidBadge background="#e53935" title={`${seasonName(season)} season available`}
            style={inline ? { display: "inline-block", marginInlineStart: 4, transform: "none", verticalAlign: "middle" } : undefined}>NEW</TrapezoidBadge>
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
    const mobile = useMobileLayout()
    const brands = useLiveQuery(() => dexsnowboards.brands.toArray())
    const brand = brands?.find(item => item.name.toLowerCase() === brandParam?.toLowerCase())?.name || brandParam
    const navigate = useNavigate()

    const query = useMemo(() => ({ brandname: brand, season }), [brand, season])

    const [ filter, setFilter ] = useState<{ riders?: string[], }>({})

    const snowboards = useSnowboards(query, filter, [ query, filter ])

    const seasons = useSeasons({ brandname: brand }, [ brand ])

    useEffect(() => {
        if (mobile) window.scrollTo(0, 0)
    }, [mobile, brandParam, season])

    const location = useLocation()
    const openBoard = (snowboard: Snowboard, selectedSize?: string) => {
        navigate(boardPath(snowboard), { state: { backgroundLocation: location, selectedSize } })
    }

    return (
        <Main className={mobile ? "mobile-catalog mobile-board-list" : undefined}
            pad={mobile ? undefined : { vertical: "medium" }} responsive={false}>
            {mobile ? (
                <header>
                    <div className="mobile-catalog-bar">
                        <span>Snowboards DB</span>
                        <Link className="mobile-catalog-back" to="/" aria-label="Back to brands">
                            <FormPrevious size="18px" aria-hidden="true" />
                            Brands
                        </Link>
                    </div>
                    <h1 className="mobile-catalog-title">{brand}</h1>
                </header>
            ) : (
                <Box direction="row" align="center" margin={{ bottom: "24px" }} pad={{ horizontal: "12px" }} gap="8px" responsive={false}>
                    <Button
                        plain
                        icon={<LinkPrevious size="24px" />}
                        aria-label="Back to brands"
                        onClick={() => navigate("/")}
                        style={{
                            width: "48px",
                            height: "48px",
                            padding: 0,
                            flexShrink: 0,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                        }}
                    />
                    <Heading level={3} margin="none" alignSelf="center" color="brand" responsive={false}>{brand}</Heading>
                </Box>
            )}

            <Box
                className="catalog-controls-viewport"
                margin={{ bottom: "large" }}
                overflow={mobile ? undefined : { horizontal: "auto" }}
                role="region"
                aria-label="Seasons and riders"
                tabIndex={mobile ? undefined : 0}
                style={{ scrollbarWidth: "none" }}
            >
                <Box
                    className="catalog-controls"
                    direction="row"
                    align="center"
                    gap={mobile ? undefined : "small"}
                    responsive={false}
                    flex={false}
                    pad={mobile ? undefined : { horizontal: "medium", vertical: "xxsmall" }}
                    style={mobile ? undefined : { width: "max-content", minWidth: "100%", maxWidth: "none" }}
                >
                    {Boolean(seasons?.length) && (
                        <Box className="catalog-filter-row" direction="row" gap={mobile ? undefined : "small"}
                            flex={false} responsive={false} role="group" aria-label="Seasons">
                            {seasons?.map(val => {
                                const selected = val === season
                                return (
                                    <AnchorLink
                                        to={brandPath(brand!, val)}
                                        key={val}
                                        aria-current={selected ? "page" : undefined}
                                        style={{ textDecoration: "none", flexShrink: 0 }}
                                        label={
                                            <Box className="catalog-filter-pill" background={selected ? "brand" : "light-2"}
                                                pad={{ vertical: "xsmall", horizontal: "medium" }} round="medium" responsive={false}>
                                                <Text size="small" weight="bold">{seasonName(val)}</Text>
                                            </Box>
                                        }
                                    />
                                )
                            })}
                        </Box>
                    )}
                    <Riders
                        mobile={mobile}
                        value={filter.riders?.[0]}
                        onChangeRiders={rider => setFilter({ ...filter, riders: rider ? [rider] : undefined })}
                    />
                </Box>
            </Box>

            {mobile && (
                <div className="catalog-lineup-heading">
                    <h2>Lineup</h2>
                    <span>{snowboards.length} {snowboards.length === 1 ? "model" : "models"}</span>
                </div>
            )}
            <Grid className="catalog-board-grid" gap={{ row: "large", column: "medium" }} columns="small" margin={{ horizontal: "medium" }}>
                {snowboards && snowboards.map(
                    (snowboard, i) => {
                        const { brandname, season, name, sizes } = snowboard

                        return (
                            <Box
                                key={`${i}-${brandname}-${season}-${name}`}
                                className="catalog-board-card"
                                gap={mobile ? undefined : "small"}
                                style={{ minWidth: 0 }}
                            >
                                <AnchorLink className="catalog-board-link" to={boardPath(snowboard)} state={{ backgroundLocation: location }}
                                    aria-label={name} style={{ textDecoration: "none", color: "inherit" }}>
                                    <Box className="catalog-board-content" gap={mobile ? undefined : "small"}>
                                        <Stack className="catalog-board-artwork" anchor="top-right" interactiveChild="first" style={{ alignSelf: "center", maxWidth: "100%" }}>
                                            <Box className="catalog-board-image-frame" width="small" height="small">
                                                <Image
                                                    fit="contain"
                                                    src={snowboardImageUrl(snowboard)}
                                                    fallback="/snowboards/blank.png"
                                                    loading={mobile ? "lazy" : undefined}
                                                    alt=""
                                                />
                                            </Box>
                                            {!mobile && <TrapezoidBadge
                                                background="light-3"
                                                color="dark-2"
                                                title={`Season ${seasonName(season)}`}
                                                style={{ transform: "none", fontStyle: "normal", padding: "0 6px 0 7px" }}
                                            >
                                                {seasonName(season)}
                                            </TrapezoidBadge>}
                                        </Stack>
                                        <Box className="catalog-board-label"><Text as={mobile ? "h3" : "span"}>{name}</Text></Box>
                                        {mobile && i === 0 && <span className="catalog-primary-action catalog-board-action">View specs</span>}
                                    </Box>
                                </AnchorLink>
                                <SizeList sizes={sizes} name={name} onSelectSize={size => openBoard(snowboard, size)} />
                            </Box>
                        )
                    }
                )}
            </Grid>
        </Main>
    )
}

function SnowboardDetails({
    snowboard,
    mobile,
    onClickClose,
    initialSize,
}: {
    snowboard: Snowboard,
    mobile: boolean,
    initialSize?: string,
    onClickClose?: () => void,
}) {
    const { brandname, name, season, specs, sizes, imagesBySize } = snowboard
    const [selectedSize, setSelectedSize] = useState(
        initialSize && sizes.includes(initialSize) ? initialSize : sizes.find(size => imagesBySize?.[size]) || sizes[0]
    )
    const [activeSection, setActiveSection] = useState(0)
    const documentRef = useRef<HTMLDivElement>(null)
    const tableScrollRef = useRef<HTMLDivElement>(null)
    const sectionRefs = useRef<(HTMLDivElement | null)[]>([])
    const technologies = snowboard.technology || []
    const sectionTitles = ["Snowboard", "Specifications", ...(technologies.length ? ["Technologies"] : [])]
    const navigateToSection = (index: number) => {
        const viewport = documentRef.current
        const section = sectionRefs.current[index]
        if (!viewport || !section) return
        viewport.scrollTop += section.getBoundingClientRect().top - viewport.getBoundingClientRect().top
        setActiveSection(index)
    }
    const updateActiveSection = () => {
        const viewport = documentRef.current
        if (!viewport) return
        if (viewport.scrollTop <= 1 && tableScrollRef.current) tableScrollRef.current.scrollLeft = 0
        if (mobile) return
        const top = viewport.getBoundingClientRect().top
        let index = 0
        sectionRefs.current.forEach((section, sectionIndex) => {
            if (section && section.getBoundingClientRect().top <= top + 40) index = sectionIndex
        })
        if (viewport.scrollTop > 0 && viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1) {
            index = sectionTitles.length - 1
        }
        setActiveSection(index)
    }
    const selectedImageUrl = imagesBySize ? imagesBySize[selectedSize] : snowboardImageUrl(snowboard)
    const sizePicker = sizes.length > 0 && (mobile || imagesBySize) && (
        <Box className="snowboard-modal-sizes" margin={{ top: "medium" }} overflow={{ horizontal: "auto" }}
            role="region" aria-label={`Sizes for ${name}`} tabIndex={0}
            style={{ scrollbarWidth: "none", overscrollBehaviorX: "contain" }}>
            <Box className="snowboard-modal-sizes-content" direction="row" gap={mobile ? undefined : "small"} justify="center" flex={false} responsive={false}
                pad={{ vertical: "xxsmall" }}
                style={{ width: "max-content", minWidth: "100%", maxWidth: "none" }}>
                {sizes.map(size =>
                    <Button key={size} plain aria-pressed={size === selectedSize}
                        style={{ flexShrink: 0 }}
                        onClick={() => setSelectedSize(size)}>
                        {({ hover, focus }) => (
                            <Box className="snowboard-modal-size"
                                background={size === selectedSize ? "brand" : hover || focus ? "light-4" : "light-2"}
                                pad={{ vertical: "xsmall", horizontal: "medium" }}
                                round={{ size: "medium" }}
                                responsive={false}
                            >
                                <Text size="small" weight="bold">{size}</Text>
                            </Box>
                        )}
                    </Button>
                )}
            </Box>
        </Box>
    )

    return (
        <Box className="snowboard-modal-details" pad={{ vertical: "medium" }} gap={mobile ? undefined : "small"} width="xlarge" flex={false}
            style={{ height: "100%", maxWidth: "100%", maxHeight: "100%", overflow: "hidden" }}>
            <Box className="snowboard-modal-header" direction="row" justify="between" align="start" flex={false} pad={{ horizontal: "medium" }}>
                {!mobile && <Heading level={3} margin="none" style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
                    <span>{brandname} {name}</span>
                    <TrapezoidBadge background="light-3" color="dark-2" title={`Season ${seasonName(season)}`}
                        style={{ transform: "translateY(-4px)", alignSelf: "flex-start", fontStyle: "normal", fontSize: "12px", lineHeight: "20px", padding: "0 10px", flexShrink: 0 }}>
                        {seasonName(season)}
                    </TrapezoidBadge>
                </Heading>}
                <Button className="snowboard-modal-close" icon={<FormClose aria-hidden="true" />} aria-label="Close" onClick={onClickClose} />
            </Box>
            {!mobile && <ThemeContext.Extend value={{ tab: { margin: "none", pad: { vertical: "xsmall" } }, tabs: { gap: "medium" } }}>
                <Tabs alignControls="start" justify="start" flex={false} margin={{ horizontal: "medium" }}
                    activeIndex={activeSection} onActive={navigateToSection}>
                    {sectionTitles.map(title => <Tab key={title} title={title} />)}
                </Tabs>
            </ThemeContext.Extend>}
            <Box ref={documentRef} className="snowboard-modal-document" flex
                overflow={{ vertical: "auto" }} pad={{ horizontal: "medium" }}
                onScroll={updateActiveSection} role="region" aria-label="Snowboard details" tabIndex={0}>
                    <Box as="section" className="snowboard-modal-overview" ref={element => { sectionRefs.current[0] = element }} flex={false}
                        aria-label="Snowboard" pad={{ bottom: "large" }}>
                        <Box className="snowboard-modal-hero" flex={false} align="center" justify="center">
                            {selectedImageUrl ?
                                <Image className="snowboard-modal-image" key={selectedImageUrl} fit="contain" src={selectedImageUrl}
                                    alt={`${brandname} ${name}${selectedSize ? `, ${selectedSize}` : ""}`} fallback="/snowboards/blank.png" /> :
                                <Text textAlign="center">Image unavailable for this size</Text>
                            }
                        </Box>
                        {mobile ? (
                            <div className="snowboard-modal-identity">
                                <Heading className="snowboard-modal-title" level={3} margin="none">{brandname} {name}</Heading>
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
                        ) : sizePicker}
                    </Box>
                    <Box as="section" className="snowboard-modal-section" ref={element => { sectionRefs.current[1] = element }} flex={false}
                        aria-label="Specifications" pad={{ bottom: technologies.length ? "large" : "none" }}>
                        <Heading className="snowboard-modal-section-title" level={4} margin={{ top: "none", bottom: "medium" }}>Specifications</Heading>
                        <Box className="snowboard-modal-table" ref={tableScrollRef} overflow={{ horizontal: "auto" }} flex={false}
                            role="region" aria-label="Specifications table" tabIndex={mobile ? 0 : undefined}>
                            <SpecsTable specs={specs} sizes={sizes}
                                capita={brandname === "CAPiTA"} jones={brandname === "Jones" && season === Season.W2026_2027}
                                selectedSize={selectedSize} onSelectSize={setSelectedSize} />
                        </Box>
                    </Box>
                    {technologies.length > 0 && <Box as="section" className="snowboard-modal-section" ref={element => { sectionRefs.current[2] = element }} flex={false}
                        aria-label="Technologies">
                        <Heading className="snowboard-modal-section-title" level={4} margin={{ top: "none", bottom: "medium" }}>Technologies</Heading>
                        {technologies.map(technology => <Text key={technology} margin={{ bottom: "small" }}>{technology.replace(/_/g, " ")}</Text>)}
                    </Box>}
            </Box>
        </Box>
    )
}

type SpecRow = Spec & { sizeLabel: string, sizeKey: string }

function SpecsTable({ specs, sizes, capita, jones, selectedSize, onSelectSize }: {
    specs: Record<string, Spec>, sizes: string[], capita: boolean, jones: boolean,
    selectedSize: string, onSelectSize: (size: string) => void,
}) {
    const detailed = capita || jones
    const columns: ColumnConfig<SpecRow>[] = [
        { property: "sizeLabel", header: "Size", primary: true, pin: true,
            render: row => <Text weight="bold" data-selected={row.sizeKey === selectedSize}>{row.sizeLabel}</Text> },
        ...(detailed ? [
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
            { property: "stanceMin", header: "Stance", render: (row: SpecRow) => `${row.stanceMin ?? ""}–${row.stanceMax ?? ""}` },
            { property: "stanceSetBack", header: "Set Back", render: (row: SpecRow) => setBack(row) },
            { property: "flex", header: "Flex" },
            { property: "weightMin", header: "Riders Weight", render: (row: SpecRow) => `${row.weightMin ?? ""}+ kg` },
        ]).map(column => ({ ...column, align: "end" as const })),
    ]
    const entries = jones
        ? sizes.filter(size => specs[size]).map(size => [size, specs[size]] as const)
        : Object.entries(specs)
    if (!detailed) entries.sort(([left], [right]) => left.localeCompare(right))
    const data = entries.map(([key, spec]) => ({
        ...spec, sizeKey: key, sizeLabel: detailed ? key : `${spec.size}${spec.wide ? "W" : ""}`,
    }))
    const visibleColumns = jones
        ? columns.filter(column => data.some(row => row[column.property as keyof SpecRow] !== undefined))
        : columns
    const selectedRow = data.find(row => row.sizeKey === selectedSize)

    return (
        <DataTable className="snowboard-specs" columns={visibleColumns}
            data={data}
            rowProps={selectedRow ? { [selectedRow.sizeLabel]: { background: "light-2" } } : undefined}
            onClickRow={({ datum }) => onSelectSize(datum.sizeKey)}
            primaryKey="sizeLabel" sortable={false} background={{ pinned: "white" }} />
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
    mobile,
    value,
    onChangeRiders,
}: {
    mobile: boolean,
    value?: string,
    onChangeRiders?: (value: string | undefined) => void,
}) {
    return (
        <Box className="catalog-filter-row catalog-rider-filters" direction="row" gap={mobile ? undefined : "small"}
            flex={false} responsive={false} role="group" aria-label="Riders">
            {["MEN", "WOMEN", "YOUTH"].map(option => (
                <Button
                    key={option}
                    plain
                    aria-pressed={value === option}
                    onClick={() => onChangeRiders?.(value === option ? undefined : option)}
                >
                    {({ hover, focus }) => (
                        <Box className="catalog-filter-pill"
                            background={value === option ? "brand" : hover || focus ? "light-4" : "light-2"}
                            pad={{ vertical: "xsmall", horizontal: "medium" }}
                            round={{ size: "medium" }}
                            responsive={false}
                        >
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
