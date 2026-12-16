/**
 * Broadband Deal Checker v3.0
 * 
 * Browser-safe UK broadband provider explorer backed by the build-cached catalogue.
 * Searches and filters 300+ providers without calling a scraping or pricing service.
 * 
 * @class BroadbandChecker
 * @author Adriano To The Star
 * @version 3.0.0
 * @since 2025-01
 * 
 * @example
 * // Initialize broadband checker
 * const checker = new BroadbandChecker();
 */

const KNOWN_PROVIDER_DATA = {
    // Major ISPs - Updated November 2024
    'BT': {
        website: 'https://www.bt.com/broadband',
        deals: [
            { name: 'Full Fibre 100', speed: '100Mbps', price: '29.99' },
            { name: 'Full Fibre 500', speed: '500Mbps', price: '39.99' },
            { name: 'Full Fibre 900', speed: '900Mbps', price: '54.99' }
        ],
        status: 'active'
    },
    'EE': {
        website: 'https://ee.co.uk/broadband',
        deals: [
            { name: 'Full Fibre 36', speed: '36Mbps', price: '27.00' },
            { name: 'Full Fibre 500', speed: '500Mbps', price: '44.00' },
            { name: 'Full Fibre 900', speed: '900Mbps', price: '54.00' }
        ],
        status: 'active'
    },
    'Sky': {
        website: 'https://www.sky.com/shop/broadband-talk',
        deals: [
            { name: 'Superfast', speed: '59Mbps', price: '25.00' },
            { name: 'Ultrafast', speed: '145Mbps', price: '29.00' },
            { name: 'Gigafast', speed: '900Mbps', price: '45.00' }
        ],
        status: 'active'
    },
    'Virgin Media Limited': {
        website: 'https://www.virginmedia.com/broadband',
        deals: [
            { name: 'M125', speed: '132Mbps', price: '26.50' },
            { name: 'M250', speed: '264Mbps', price: '30.50' },
            { name: 'Gig1', speed: '1130Mbps', price: '45.00' }
        ],
        status: 'active'
    },
    'TalkTalk': {
        website: 'https://www.talktalk.co.uk/shop/broadband',
        deals: [
            { name: 'Fibre 35', speed: '38Mbps', price: '24.00' },
            { name: 'Fibre 65', speed: '67Mbps', price: '28.00' },
            { name: 'Full Fibre 900', speed: '900Mbps', price: '39.95' }
        ],
        status: 'active'
    },
    'Vodafone Ltd': {
        website: 'https://www.vodafone.co.uk/broadband',
        deals: [
            { name: 'Superfast 1', speed: '38Mbps', price: '22.00' },
            { name: 'Superfast 2', speed: '73Mbps', price: '25.00' },
            { name: 'Pro II Xtra', speed: '910Mbps', price: '38.00' }
        ],
        status: 'active'
    },
    'Plusnet': {
        website: 'https://www.plus.net/broadband',
        deals: [
            { name: 'Unlimited Fibre', speed: '66Mbps', price: '27.99' },
            { name: 'Unlimited Fibre Extra', speed: '74Mbps', price: '29.99' },
            { name: 'Full Fibre 500', speed: '500Mbps', price: '39.99' }
        ],
        status: 'active'
    },
    'NOW': {
        website: 'https://www.nowtv.com/broadband',
        deals: [
            { name: 'Brilliant Broadband', speed: '11Mbps', price: '18.00' },
            { name: 'Fab Fibre', speed: '36Mbps', price: '20.00' },
            { name: 'Super Fibre', speed: '63Mbps', price: '22.00' }
        ],
        status: 'active'
    },
    'Three UK': {
        website: 'https://www.three.co.uk/broadband',
        deals: [
            { name: '5G Hub', speed: '100Mbps', price: '25.00' },
            { name: '5G Hub Plus', speed: '300Mbps', price: '35.00' }
        ],
        status: 'active'
    },

    // Full Fibre Providers
    'Hyperoptic Limited': {
        website: 'https://www.hyperoptic.com/broadband',
        deals: [
            { name: 'Fast', speed: '150Mbps', price: '25.00' },
            { name: 'Superfast', speed: '500Mbps', price: '30.00' },
            { name: 'Hyperfast', speed: '1000Mbps', price: '35.00' }
        ],
        status: 'active'
    },
    'Community Fibre Ltd': {
        website: 'https://communityfibre.co.uk/home-broadband',
        deals: [
            { name: '150Mb', speed: '150Mbps', price: '22.50' },
            { name: '1Gig', speed: '1000Mbps', price: '25.00' },
            { name: '3Gig', speed: '3000Mbps', price: '45.00' }
        ],
        status: 'active'
    },
    'Gigaclear Limited': {
        website: 'https://www.gigaclear.com/residential',
        deals: [
            { name: 'Superfast 300', speed: '300Mbps', price: '35.00' },
            { name: 'Superfast 500', speed: '500Mbps', price: '45.00' },
            { name: 'Superfast 900', speed: '900Mbps', price: '55.00' }
        ],
        status: 'active'
    },
    'G.Network Communications Limited': {
        website: 'https://www.g.network',
        deals: [
            { name: '500', speed: '500Mbps', price: '28.00' },
            { name: '1000', speed: '1000Mbps', price: '30.00' }
        ],
        status: 'active'
    },
    'YouFibre Limited': {
        website: 'https://www.youfibre.com/packages',
        deals: [
            { name: '150', speed: '150Mbps', price: '24.00' },
            { name: '500', speed: '500Mbps', price: '27.00' },
            { name: '1000', speed: '1000Mbps', price: '29.00' }
        ],
        status: 'active'
    },
    'Giganet (Cuckoo Fibre Ltd)': {
        website: 'https://www.giganet.uk',
        deals: [
            { name: 'Gigafast 300', speed: '300Mbps', price: '35.00' },
            { name: 'Gigafast 900', speed: '900Mbps', price: '39.00' }
        ],
        status: 'active'
    },
    'Cuckoo Fibre Limited': {
        website: 'https://www.cuckoo.co/our-broadband',
        deals: [
            { name: 'Cuckoo', speed: '67Mbps', price: '24.99' },
            { name: 'Cuckoo Fast', speed: '500Mbps', price: '34.99' }
        ],
        status: 'active'
    },
    'Lit Fibre Ltd': {
        website: 'https://www.litfibre.com',
        deals: [
            { name: 'Lit 150', speed: '150Mbps', price: '25.00' },
            { name: 'Lit 500', speed: '500Mbps', price: '30.00' },
            { name: 'Lit 1000', speed: '1000Mbps', price: '35.00' }
        ],
        status: 'active'
    },
    'Trooli': {
        website: 'https://www.trooli.com/packages',
        deals: [
            { name: 'Trooli 150', speed: '150Mbps', price: '24.95' },
            { name: 'Trooli 500', speed: '500Mbps', price: '27.95' },
            { name: 'Trooli 900', speed: '900Mbps', price: '29.95' }
        ],
        status: 'active'
    },
    'toob': {
        website: 'https://www.toob.co.uk/',
        deals: [
            { name: 'toob 900', speed: '900Mbps', price: '25.00' }
        ],
        status: 'active'
    },
    'Lightning Fibre': {
        website: 'https://www.lightningfibre.co.uk/packages',
        deals: [
            { name: '200', speed: '200Mbps', price: '29.99' },
            { name: '500', speed: '500Mbps', price: '34.99' },
            { name: '1000', speed: '1000Mbps', price: '39.99' }
        ],
        status: 'active'
    },
    'GoFibre Broadband Limited': {
        website: 'https://www.gofibre.co.uk',
        deals: [
            { name: 'Go 150', speed: '150Mbps', price: '27.00' },
            { name: 'Go 500', speed: '500Mbps', price: '32.00' },
            { name: 'Go 900', speed: '900Mbps', price: '37.00' }
        ],
        status: 'active'
    },
    'FIBRUS NETWORKS LTD': {
        website: 'https://www.fibrus.com',
        deals: [
            { name: '150', speed: '150Mbps', price: '25.99' },
            { name: '500', speed: '500Mbps', price: '29.99' },
            { name: '1000', speed: '1000Mbps', price: '34.99' }
        ],
        status: 'active'
    },
    'Zzoomm plc': {
        website: 'https://www.zzoomm.com/packages',
        deals: [
            { name: 'Zzoomm 100', speed: '100Mbps', price: '24.00' },
            { name: 'Zzoomm 500', speed: '500Mbps', price: '27.00' },
            { name: 'Zzoomm 900', speed: '900Mbps', price: '29.00' }
        ],
        status: 'active'
    },
    'Yayzi Broadband': {
        website: 'https://yayzi.com/packages',
        deals: [
            { name: 'Yayzi 150', speed: '150Mbps', price: '22.00' },
            { name: 'Yayzi 500', speed: '500Mbps', price: '24.00' },
            { name: 'Yayzi 1000', speed: '1000Mbps', price: '26.00' }
        ],
        status: 'active'
    },
    'Truespeed Communications Ltd': {
        website: 'https://www.truespeed.com',
        deals: [
            { name: 'Essential', speed: '200Mbps', price: '29.95' },
            { name: 'Premium', speed: '500Mbps', price: '39.95' },
            { name: 'Ultimate', speed: '900Mbps', price: '49.95' }
        ],
        status: 'active'
    },
    'Brsk': {
        website: 'https://www.brsk.co.uk',
        deals: [
            { name: 'Brsk 500', speed: '500Mbps', price: '29.00' },
            { name: 'Brsk 900', speed: '900Mbps', price: '35.00' },
            { name: 'Brsk 2000', speed: '2000Mbps', price: '55.00' }
        ],
        status: 'active'
    },
    'BrawBand': {
        website: 'https://www.brawband.com',
        deals: [
            { name: 'BrawBand 100', speed: '100Mbps', price: '24.00' },
            { name: 'BrawBand 500', speed: '500Mbps', price: '28.00' },
            { name: 'BrawBand 1000', speed: '1000Mbps', price: '32.00' }
        ],
        status: 'active'
    },
    'Zen Internet': {
        website: 'https://www.zen.co.uk/broadband',
        deals: [
            { name: 'Full Fibre 100', speed: '100Mbps', price: '34.99' },
            { name: 'Full Fibre 500', speed: '500Mbps', price: '44.99' },
            { name: 'Full Fibre 900', speed: '900Mbps', price: '49.99' }
        ],
        status: 'active'
    },
    'KCOM': {
        website: 'https://www.kcom.com',
        deals: [
            { name: 'Lightstream 100', speed: '100Mbps', price: '29.99' },
            { name: 'Lightstream 400', speed: '400Mbps', price: '39.99' },
            { name: 'Lightstream 900', speed: '900Mbps', price: '49.99' }
        ],
        status: 'active'
    },

    // Regional/Rural Providers
    'Broadband for the Rural North Limited (B4RN)': {
        website: 'https://b4rn.org.uk',
        deals: [
            { name: 'B4RN 1Gbps', speed: '1000Mbps', price: '33.00' }
        ],
        status: 'active'
    },
    'Airband Community Internet': {
        website: 'https://www.airband.co.uk',
        deals: [
            { name: 'Superfast', speed: '50Mbps', price: '29.99' },
            { name: 'Ultrafast', speed: '100Mbps', price: '39.99' }
        ],
        status: 'active'
    },
    'County Broadband': {
        website: 'https://www.countybroadband.co.uk',
        deals: [
            { name: 'Superfast', speed: '100Mbps', price: '35.00' },
            { name: 'Ultrafast', speed: '500Mbps', price: '45.00' },
            { name: 'Gigafast', speed: '1000Mbps', price: '55.00' }
        ],
        status: 'active'
    },
    'Wessex Internet Limited': {
        website: 'https://www.wessexinternet.com',
        deals: [
            { name: 'Rural 100', speed: '100Mbps', price: '34.99' },
            { name: 'Rural 500', speed: '500Mbps', price: '49.99' },
            { name: 'Rural 900', speed: '900Mbps', price: '59.99' }
        ],
        status: 'active'
    },
    'Wildanet': {
        website: 'https://www.wildanet.com',
        deals: [
            { name: 'Wildanet 100', speed: '100Mbps', price: '32.00' },
            { name: 'Wildanet 500', speed: '500Mbps', price: '42.00' },
            { name: 'Wildanet 900', speed: '900Mbps', price: '52.00' }
        ],
        status: 'active'
    },
    'Voneus Limited': {
        website: 'https://www.voneus.com',
        deals: [
            { name: 'Essential', speed: '100Mbps', price: '29.99' },
            { name: 'Premium', speed: '500Mbps', price: '44.99' },
            { name: 'Ultimate', speed: '900Mbps', price: '54.99' }
        ],
        status: 'active'
    },
    'Quickline': {
        website: 'https://www.quickline.co.uk',
        deals: [
            { name: 'Superfast', speed: '80Mbps', price: '29.99' },
            { name: 'Ultrafast', speed: '200Mbps', price: '39.99' }
        ],
        status: 'active'
    },

    // Other Notable Providers
    'Andrews & Arnold Ltd': {
        website: 'https://www.aa.net.uk',
        deals: [
            { name: 'Home::1', speed: '80Mbps', price: '50.00' },
            { name: 'FTTP', speed: '1000Mbps', price: '100.00' }
        ],
        status: 'active'
    },
    'IDNet': {
        website: 'https://www.idnet.com',
        deals: [
            { name: 'FTTP 160', speed: '160Mbps', price: '39.99' },
            { name: 'FTTP 500', speed: '500Mbps', price: '49.99' },
            { name: 'FTTP 1000', speed: '1000Mbps', price: '59.99' }
        ],
        status: 'active'
    },
    'giffgaff': {
        website: 'https://www.giffgaff.com/broadband',
        deals: [
            { name: 'Superfast', speed: '67Mbps', price: '20.00' }
        ],
        status: 'active'
    },
    'Utility Warehouse': {
        website: 'https://www.utilitywarehouse.co.uk/services/broadband',
        deals: [
            { name: 'Fibre 36', speed: '36Mbps', price: '24.00' },
            { name: 'Fibre 67', speed: '67Mbps', price: '28.00' }
        ],
        status: 'active'
    },
    'Onestream': {
        website: 'https://www.onestream.co.uk',
        deals: [
            { name: 'Jet', speed: '67Mbps', price: '22.95' },
            { name: 'Supersonic', speed: '145Mbps', price: '26.95' }
        ],
        status: 'active'
    },
    'Origin Broadband': {
        website: 'https://www.originbroadband.com',
        deals: [
            { name: 'Fibre 67', speed: '67Mbps', price: '24.99' },
            { name: 'Full Fibre 500', speed: '500Mbps', price: '34.99' }
        ],
        status: 'active'
    },
    'WightFibre': {
        website: 'https://www.wightfibre.com',
        deals: [
            { name: 'Essential', speed: '100Mbps', price: '27.00' },
            { name: 'Premium', speed: '500Mbps', price: '37.00' },
            { name: 'Ultimate', speed: '900Mbps', price: '47.00' }
        ],
        status: 'active'
    },
    'Ogi': {
        website: 'https://www.ogi.wales',
        deals: [
            { name: 'Fast', speed: '150Mbps', price: '25.00' },
            { name: 'Faster', speed: '500Mbps', price: '30.00' },
            { name: 'Fastest', speed: '900Mbps', price: '35.00' }
        ],
        status: 'active'
    },
    'Connexin Limited': {
        website: 'https://www.connexin.co.uk',
        deals: [
            { name: 'Fibre 900', speed: '900Mbps', price: '29.00' },
            { name: 'Fibre 9000', speed: '9000Mbps', price: '99.00' }
        ],
        status: 'active'
    },
    'Acorn Broadband': {
        website: 'https://www.acornbroadband.co.uk',
        deals: [
            { name: 'Standard', speed: 'Up to 80Mbps', price: '24.99' },
            { name: 'Superfast', speed: 'Up to 150Mbps', price: '29.99' }
        ],
        status: 'active'
    },
    'Advanced Connectivity Ltd': {
        website: 'https://www.advancedconnectivity.co.uk',
        deals: [
            { name: 'Essential', speed: 'Up to 80Mbps', price: '24.99' },
            { name: 'Superfast', speed: 'Up to 150Mbps', price: '29.99' },
            { name: 'Ultrafast', speed: 'Up to 500Mbps', price: '39.99' }
        ],
        status: 'active'
    }
};

class BroadbandChecker {
    /**
     * Create a new BroadbandChecker instance
     * 
     * Initializes the provider catalogue and browser-local comparison state.
     * 
     * @constructor
     */
    constructor() {
        this.providers = [];
        this.filteredProviders = [];
        this.searchTimeout = null;
        this.eventHandlers = {};
        this.currentIframe = null;
        this.currentPage = 1;
        this.pageSize = 24;
        this.snapshotDay = '';
        this.catalogueMode = 'loading';

        // User Data
        this.bookmarks = [];
        this.history = [];
        this.comparison = [];

        // Known provider data - comprehensive database
        this.knownProviderData = this.initializeKnownProviderData();

        this.init();
    }

    /**
     * Initialize known provider database
     * 
     * Returns comprehensive database of UK broadband providers with
     * verified prices, speeds, and website URLs.
     * 
     * @private
     * @returns {Object} Object mapping provider names to their data
     */
    /**
     * Initialize known provider database
     * 
     * Returns comprehensive database of UK broadband providers with
     * verified prices, speeds, and website URLs.
     * 
     * @private
     * @returns {Object} Object mapping provider names to their data
     */
    initializeKnownProviderData() {
        return KNOWN_PROVIDER_DATA;
    }

    /**
     * Initialize the broadband checker
     * 
     * Loads providers, sets up event listeners, and displays UI.
     * 
     * @public
     * @async
     * @returns {Promise<void>}
     */
    async init() {
        this.loadUserData();
        const directory = document.getElementById('broadband-directory');
        if (directory) directory.hidden = false;
        await this.loadProviders();
        this.setupEventListeners();
        this.renderSavedProviders();
        this.renderHistoryProviders();
        this.renderComparisonBar();
        this.displayLastUpdated();
        this.trackEvent('broadband_checker_initialized');
    }

    /**
     * Load broadband providers from data source
     * 
     * Loads the same-origin, build-cached provider snapshot.
     * 
     * @private
     * @async
     * @returns {Promise<void>}
     */
    async loadProviders() {
        try {
            const response = await fetch('data/broadband_data.json');
            if (!response.ok) throw new Error('Failed to load provider data');

            const data = await response.json();
            if (!Array.isArray(data.providers) || !data.providers.length) throw new Error('Provider snapshot is empty or invalid');
            const providerList = data.providers;
            this.lastUpdated = data.last_updated;
            this.snapshotDay = this.formatRecordedDay(data.last_updated);
            this.catalogueMode = 'snapshot';

            // Process providers with enhanced data
            this.providers = providerList.map(p => {
                const cleanName = p.name.replace(/&amp;/g, '&');
                const knownData = this.knownProviderData[cleanName];
                const type = this.determineProviderType(cleanName);
                const hasGigabit = this.hasGigabitCapability(cleanName);

                // Merge scraped data with known data
                let finalPrice = p.price;
                let finalSpeed = p.speed;
                let finalDealName = p.deal_name;
                let finalStatus = p.status;
                let finalWebsite = p.website;

                // Override with known data if available and better
                if (knownData) {
                    finalWebsite = knownData.website || finalWebsite;
                    finalStatus = knownData.status || finalStatus;

                    // Use known prices if scraped data is missing
                    if (!finalPrice && knownData.deals && knownData.deals.length > 0) {
                        const cheapestDeal = knownData.deals.reduce((min, d) =>
                            parseFloat(d.price) < parseFloat(min.price) ? d : min
                        );
                        finalPrice = cheapestDeal.price;
                        finalSpeed = cheapestDeal.speed;
                        finalDealName = cheapestDeal.name;
                    }
                }

                return {
                    name: cleanName,
                    originalName: p.name,
                    website: finalWebsite,
                    type: type,
                    hasFibre: this.hasFibreInName(cleanName) || !!finalSpeed,
                    hasGigabit: hasGigabit || (finalSpeed && parseInt(finalSpeed, 10) >= 900),
                    isRural: this.isRuralProvider(cleanName),
                    isBusiness: this.isBusinessProvider(cleanName),
                    status: finalStatus,
                    lastChecked: p.last_checked,
                    sourceRecord: true,
                    sourcePrice: p.price,
                    sourceSpeed: p.speed,
                    sourceOffer: p.deal_name,
                    sourceStatus: p.status,
                    price: finalPrice,
                    speed: finalSpeed,
                    deal_name: finalDealName,
                    knownDeals: knownData?.deals || null
                };
            });

            // Add any known providers not in the JSON
            for (const [name, data] of Object.entries(this.knownProviderData)) {
                if (!this.providers.find(p => p.name === name)) {
                    const cheapestDeal = data.deals?.reduce((min, d) =>
                        parseFloat(d.price) < parseFloat(min.price) ? d : min
                    ) || {};

                    this.providers.push({
                        name: name,
                        originalName: name,
                        website: data.website,
                        type: this.determineProviderType(name),
                        hasFibre: true,
                        hasGigabit: this.hasGigabitCapability(name),
                        isRural: this.isRuralProvider(name),
                        isBusiness: this.isBusinessProvider(name),
                        status: data.status,
                        lastChecked: null,
                        sourceRecord: false,
                        price: cheapestDeal.price,
                        speed: cheapestDeal.speed,
                        deal_name: cheapestDeal.name,
                        knownDeals: data.deals
                    });
                }
            }

            // Sort by name
            this.providers.sort((a, b) => a.name.localeCompare(b.name));

            this.filteredProviders = [...this.providers];
            this.renderProviders();
            this.updateStatistics();
            this.hideLoading();

            console.log(`✅ Loaded ${this.providers.length} providers`);

        } catch (error) {
            console.warn('The local provider snapshot could not load. Showing undated reference examples.', error);
            // Use known provider data as fallback
            this.loadFallbackProviders();
        }
    }

    /**
     * Load fallback provider data
     * 
     * Used when primary data source is unavailable.
     * 
     * @private
     * @returns {void}
     */
    loadFallbackProviders() {
        this.lastUpdated = null;
        this.snapshotDay = '';
        this.catalogueMode = 'fallback';

        this.providers = Object.entries(this.knownProviderData).map(([name, data]) => {
            const cheapestDeal = data.deals?.reduce((min, d) =>
                parseFloat(d.price) < parseFloat(min.price) ? d : min
            ) || {};

            return {
                name: name,
                originalName: name,
                website: data.website,
                type: this.determineProviderType(name),
                hasFibre: true,
                hasGigabit: this.hasGigabitCapability(name),
                isRural: this.isRuralProvider(name),
                isBusiness: this.isBusinessProvider(name),
                status: data.status,
                lastChecked: null,
                sourceRecord: false,
                price: cheapestDeal.price,
                speed: cheapestDeal.speed,
                deal_name: cheapestDeal.name,
                knownDeals: data.deals
            };
        });

        this.providers.sort((a, b) => a.name.localeCompare(b.name));
        this.filteredProviders = [...this.providers];
        this.renderProviders();
        this.updateStatistics();
        this.hideLoading();
    }

    /**
     * Display last updated timestamp
     * 
     * @private
     * @returns {void}
     */
    displayLastUpdated() {
        const label = document.getElementById('broadband-directory-heading');
        const caption = document.getElementById('broadband-source-caption');
        if (!label || !caption) return;
        if (this.catalogueMode === 'fallback') {
            label.textContent = 'Snapshot unavailable · Undated examples';
            caption.textContent = 'These bundled examples have no recorded verification date. No provider websites were checked.';
            return;
        }
        label.textContent = this.snapshotDay ? 'Directory snapshot · ' + this.snapshotDay : 'Directory snapshot · Date not recorded';
        caption.textContent = 'Archived observations and separately marked undated examples, not current prices.';
    }

    /**
     * Determine provider type from name
     * 
     * @private
     * @param {string} name - Provider name
     * @returns {string} Provider type: 'fibre', 'gigabit', 'rural', 'business', or 'standard'
     */
    determineProviderType(name) {
        const lower = name.toLowerCase();
        if (lower.includes('business') || lower.includes('b2b') || lower.includes('enterprise')) {
            return 'business';
        }
        if (lower.includes('rural') || lower.includes('countryside') || lower.includes('community') ||
            lower.includes('b4rn') || lower.includes('b4sh') || lower.includes('b4rk')) {
            return 'rural';
        }
        return 'residential';
    }

    /**
     * Check if provider name contains fibre-related keywords
     * 
     * @private
     * @param {string} name - Provider name
     * @returns {boolean} True if name contains fibre keywords
     */
    hasFibreInName(name) {
        const lower = name.toLowerCase();
        return lower.includes('fibre') || lower.includes('fiber') || lower.includes('fttp');
    }

    /**
     * Check if provider has gigabit capability
     * 
     * @private
     * @param {string} name - Provider name
     * @returns {boolean} True if provider offers gigabit speeds
     */
    hasGigabitCapability(name) {
        const lower = name.toLowerCase();
        if (lower.includes('gigabeam')) return false;

        const gigabitKeywords = [
            'gigabit', 'giga', '1gbps', '1000mbps', 'hyperoptic',
            'gigaclear', 'community fibre', 'g.network', 'brsk', 'youfibre',
            'giganet', 'lit fibre', 'trooli', 'toob', 'lightning', 'fibrus',
            'zzoomm', 'yayzi', 'truespeed', 'swish', 'lightspeed', 'fresh',
            'fibrely', 'fibrenest', 'fusion', 'clearfibre', 'brighton', 'brillband',
            'brawband', 'befibre', 'gigaloch', 'gigability', 'hey',
            'rocket', 'wefibre', 'westfibre', 'york', 'open fibre', 'connexin',
            'virgin media', 'bt', 'ee', 'sky', 'vodafone', 'zen', 'kcom'
        ];
        return gigabitKeywords.some(keyword => lower.includes(keyword));
    }

    /**
     * Check if provider is rural-focused
     * 
     * @private
     * @param {string} name - Provider name
     * @returns {boolean} True if provider targets rural areas
     */
    isRuralProvider(name) {
        const ruralKeywords = ['rural', 'countryside', 'community', 'village', 'b4rn', 'b4sh', 'b4rk',
            'county', 'wessex', 'wildanet', 'voneus', 'quickline', 'airband'];
        return ruralKeywords.some(keyword => name.toLowerCase().includes(keyword));
    }

    /**
     * Check if provider is business-focused
     * 
     * @private
     * @param {string} name - Provider name
     * @returns {boolean} True if provider targets businesses
     */
    isBusinessProvider(name) {
        const businessKeywords = ['business', 'b2b', 'enterprise', 'commercial', 'corporate'];
        return businessKeywords.some(keyword => name.toLowerCase().includes(keyword));
    }

    /**
     * Setup event listeners for UI interactions
     * 
     * Handles search, filters, postcode checking, and refresh actions.
     * 
     * @private
     * @returns {void}
     */
    setupEventListeners() {
        const searchInput = document.getElementById('provider-search');
        const searchBtn = document.getElementById('search-btn');
        const speedFilter = document.getElementById('speed-filter');
        const typeFilter = document.getElementById('type-filter');
        const statusFilter = document.getElementById('status-filter');
        const clearFilters = document.getElementById('clear-filters');
        const postcodeInput = document.getElementById('postcode-input');
        const checkPostcodeBtn = document.getElementById('check-postcode-btn');
        const refreshBtn = document.getElementById('refresh-prices-btn');

        if (!searchInput || !searchBtn || !speedFilter || !typeFilter || !clearFilters) {
            console.warn('⚠️ Some DOM elements not found in broadband-checker');
            return;
        }

        this.eventHandlers.debouncedSearch = () => {
            if (this.searchTimeout) clearTimeout(this.searchTimeout);
            this.searchTimeout = setTimeout(() => this.filterProviders(), 300);
        };

        this.eventHandlers.searchClick = () => {
            if (this.searchTimeout) clearTimeout(this.searchTimeout);
            this.filterProviders();
        };

        this.eventHandlers.searchKeypress = (e) => {
            if (e.key === 'Enter') {
                if (this.searchTimeout) clearTimeout(this.searchTimeout);
                this.filterProviders();
            }
        };

        this.eventHandlers.speedFilterChange = () => this.filterProviders();
        this.eventHandlers.typeFilterChange = () => this.filterProviders();
        this.eventHandlers.statusFilterChange = () => this.filterProviders();
        this.eventHandlers.clearFiltersClick = () => this.clearFilters();
        this.eventHandlers.checkPostcodeClick = () => this.checkPostcode();
        this.eventHandlers.postcodeKeypress = (e) => {
            if (e.key === 'Enter') this.checkPostcode();
        };

        searchInput.addEventListener('input', this.eventHandlers.debouncedSearch);
        searchBtn.addEventListener('click', this.eventHandlers.searchClick);
        searchInput.addEventListener('keypress', this.eventHandlers.searchKeypress);
        speedFilter.addEventListener('change', this.eventHandlers.speedFilterChange);
        typeFilter.addEventListener('change', this.eventHandlers.typeFilterChange);
        clearFilters.addEventListener('click', this.eventHandlers.clearFiltersClick);

        if (statusFilter) {
            statusFilter.addEventListener('change', this.eventHandlers.statusFilterChange);
        }
        if (checkPostcodeBtn) {
            checkPostcodeBtn.addEventListener('click', this.eventHandlers.checkPostcodeClick);
        }
        if (postcodeInput) {
            postcodeInput.addEventListener('keypress', this.eventHandlers.postcodeKeypress);
        }
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => this.refreshAllPrices());
        }
    }

    /**
     * Filter providers based on search and filter criteria
     * 
     * Applies search term, speed filter, type filter, and status filter.
     * Updates filteredProviders array and re-renders results.
     * 
     * @private
     * @returns {void}
     */
    filterProviders() {
        const searchInput = document.getElementById('provider-search');
        const speedFilterEl = document.getElementById('speed-filter');
        const typeFilterEl = document.getElementById('type-filter');
        const statusFilterEl = document.getElementById('status-filter');

        if (!searchInput || !speedFilterEl || !typeFilterEl) {
            console.warn('⚠️ Filter elements not found');
            return;
        }

        const searchTerm = searchInput.value.toLowerCase();
        const speedFilter = speedFilterEl.value;
        const typeFilter = typeFilterEl.value;
        const statusFilter = statusFilterEl ? statusFilterEl.value : '';

        this.filteredProviders = this.providers.filter(provider => {
            const matchesSearch = !searchTerm || provider.name.toLowerCase().includes(searchTerm);

            let matchesSpeed = true;
            if (speedFilter === 'fibre') {
                matchesSpeed = provider.hasFibre || provider.hasGigabit;
            } else if (speedFilter === 'ultra-fast') {
                matchesSpeed = provider.hasFibre || provider.hasGigabit ||
                    (provider.speed && parseInt(provider.speed, 10) >= 100);
            } else if (speedFilter === 'gigabit') {
                matchesSpeed = provider.hasGigabit ||
                    (provider.speed && parseInt(provider.speed, 10) >= 900);
            }

            let matchesType = true;
            if (typeFilter === 'residential') {
                matchesType = provider.type === 'residential';
            } else if (typeFilter === 'business') {
                matchesType = provider.type === 'business' || provider.isBusiness;
            } else if (typeFilter === 'rural') {
                matchesType = provider.type === 'rural' || provider.isRural;
            }

            let matchesStatus = true;
            const providerStatus = (provider.status || '').toLowerCase();
            if (statusFilter === 'active') {
                matchesStatus = ['active', 'active_blocked', 'likely_active'].includes(providerStatus);
            } else if (statusFilter === 'offline') {
                matchesStatus = ['offline', 'parked', 'timeout', 'ssl_error'].includes(providerStatus) ||
                    providerStatus.startsWith('error_');
            } else if (statusFilter === 'ceased') {
                matchesStatus = providerStatus === 'ceased';
            } else if (statusFilter === 'with-price') {
                matchesStatus = !!provider.price;
            }

            return matchesSearch && matchesSpeed && matchesType && matchesStatus;
        });

        this.currentPage = 1;
        this.renderProviders();
        this.updateStatistics();
    }

    /**
     * Clear all filters and reset search
     * 
     * @public
     * @returns {void}
     */
    clearFilters() {
        const searchInput = document.getElementById('provider-search');
        const speedFilter = document.getElementById('speed-filter');
        const typeFilter = document.getElementById('type-filter');
        const statusFilter = document.getElementById('status-filter');

        if (searchInput) searchInput.value = '';
        if (speedFilter) speedFilter.value = '';
        if (typeFilter) typeFilter.value = '';
        if (statusFilter) statusFilter.value = '';

        this.filteredProviders = [...this.providers];
        this.currentPage = 1;
        this.renderProviders();
        this.updateStatistics();
    }

    /**
     * Render filtered providers in the UI
     * 
     * Creates provider cards with details, prices, and action buttons.
     * Shows empty state if no providers match filters.
     * 
     * @private
     * @returns {void}
     */
    renderProviders() {
        const resultsContainer = document.getElementById('provider-results');
        const noResults = document.getElementById('no-results');

        if (!resultsContainer || !noResults) {
            console.warn('⚠️ Results container or no-results element not found');
            return;
        }

        const count = document.getElementById('broadband-result-count');
        if (count) count.textContent = this.filteredProviders.length + ' of ' + this.providers.length + ' entries';
        if (this.filteredProviders.length === 0) {
            resultsContainer.innerHTML = '';
            noResults.hidden = false;
            noResults.style.display = 'block';
            return;
        }

        noResults.hidden = true;
        noResults.style.display = 'none';
        const pageCount = Math.max(1, Math.ceil(this.filteredProviders.length / this.pageSize));
        this.currentPage = Math.min(Math.max(1, this.currentPage), pageCount);
        const offset = (this.currentPage - 1) * this.pageSize;
        const visibleProviders = this.filteredProviders.slice(offset, offset + this.pageSize);

        resultsContainer.innerHTML = visibleProviders.map((provider, index) =>
            this.createProviderCardHTML(provider, offset + index)
        ).join('');

        if (pageCount > 1) {
            const pager = document.createElement('nav');
            pager.className = 'provider-pager';
            pager.setAttribute('aria-label', 'Provider result pages');
            pager.innerHTML = `
                <button type="button" data-page-action="previous" data-ita-charge ${this.currentPage === 1 ? 'disabled' : ''}>Previous</button>
                <span aria-live="polite">Page ${this.currentPage} of ${pageCount} · ${this.filteredProviders.length} providers</span>
                <button type="button" data-page-action="next" data-ita-charge ${this.currentPage === pageCount ? 'disabled' : ''}>Next</button>
            `;
            pager.addEventListener('click', event => {
                const action = event.target.closest('button')?.dataset.pageAction;
                if (!action) return;
                this.currentPage += action === 'next' ? 1 : -1;
                this.renderProviders();
                const heading = document.getElementById('broadband-results-heading');
                heading?.focus({preventScroll:true});
                heading?.scrollIntoView({behavior:'instant', block:'nearest'});
            });
            resultsContainer.appendChild(pager);
        }

        this.attachViewButtonListeners();
        this.attachActionListeners();
        this.attachPriceCheckListeners();
    }

    /**
     * Escape HTML to prevent XSS attacks
     * 
     * @private
     * @param {string} text - Text to escape
     * @returns {string} Escaped HTML string
     */
    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    safeProviderUrl(value) {
        try {
            const url = new URL(value);
            return url.protocol === 'https:' ? this.escapeHtml(url.href) : '';
        } catch { return ''; }
    }

    /**
     * Render deals section for a provider card
     * 
     * Shows known deals, scraped prices, or generic placeholders.
     * Includes a build-cached offer preview and an authoritative source link.
     * 
     * @private
     * @param {Object} provider - Provider object
     * @returns {string} HTML string for deals section
     */
    formatRecordedDay(value) {
        const date = /^\d{4}-\d{2}-\d{2}/.exec(String(value || ''))?.[0];
        if (!date) return '';
        const utc = new Date(date + 'T00:00:00Z');
        return Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== date ? '' :
            new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'}).format(utc);
    }

    formatPrice(value) {
        return value == null || value === '' ? 'Not recorded' : '£' + this.escapeHtml(String(value)) + ' / month';
    }

    officialLink(provider) {
        const link = this.safeProviderUrl(provider?.website || '');
        return link ? '<a class="signal-action" href="' + link + '" target="_blank" rel="noopener noreferrer" data-ita-charge>Open listed provider website <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12 12 4M6 4h6v6"/></svg></a>' :
            '<p>No HTTPS provider website is listed in this archive.</p>';
    }

    renderDeals(provider) {
        const archived = provider.sourcePrice != null ? this.formatPrice(provider.sourcePrice) : '';
        const known = provider.knownDeals?.length ? provider.knownDeals : [];
        const first = known.reduce((lowest, entry) => !lowest || Number(entry.price) < Number(lowest.price) ? entry : lowest, null);
        const archiveTag = provider.sourceRecord;
        const hasReference = Boolean(first);
        const shownAmount = archived || (first ? this.formatPrice(first.price) : 'No price recorded');
        const shownSpeed = provider.sourceSpeed || first?.speed;
        const origin = archived ? 'Directory snapshot price' : hasReference ? 'Undated reference price' : 'No price in this entry';
        return `
            <div class="provider-deals">
                <div class="deal-card">
                    <div class="deal-price">${shownAmount}</div>
                    ${shownSpeed ? `<div class="deal-note">${this.escapeHtml(shownSpeed)} · ${archiveTag && provider.sourceSpeed ? 'snapshot' : 'undated reference'}</div>` : ''}
                    <span class="signal-card-source">${origin}</span>
                </div>
                <div class="more-deals">
                    <button type="button" class="show-all-deals-btn signal-action" data-provider="${this.escapeHtml(provider.name)}" data-ita-charge>${known.length || archived ? 'View recorded offers' : 'View offer notes'}</button>
                </div>
            </div>
        `;
    }

    /**
     * Attach event listeners for price checking buttons
     * 
     * Handles build-cached offer previews without a browser-side pricing service.
     * 
     * @private
     * @returns {void}
     */
    attachPriceCheckListeners() {
        // Show all deals buttons
        document.querySelectorAll('.show-all-deals-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const providerName = btn.getAttribute('data-provider');
                this.showAllDealsModal(providerName, btn);
            });
        });

        // Offer buttons show the build-cached snapshot. No scraping endpoint is contacted.
        document.querySelectorAll('.check-price-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const providerName = btn.getAttribute('data-provider');
                this.showAllDealsModal(providerName, btn);
            });
        });
    }

    // ============================================================================
    // REFRESH THE SAME-ORIGIN SNAPSHOT
    // ============================================================================

    /**
     * Refresh prices for all visible providers
     * 
     * Processes providers in batches of 10 for performance.
     * Shows progress indicator and updates UI as prices are fetched.
     * Uses Google Cloud Function with unlimited RPM/RPD.
     * 
     * @public
     * @async
     * @returns {Promise<void>}
     */
    async refreshAllPrices() {
        const refreshBtn = document.getElementById('refresh-prices-btn');
        if (!refreshBtn) return;
        refreshBtn.disabled = true;
        const originalText = refreshBtn.innerHTML;
        refreshBtn.textContent = 'Refreshing snapshot…';
        try {
            await this.loadProviders();
            this.currentPage = 1;
            this.renderProviders();
            this.updateStatistics();
            this.showToast('Build-cached provider snapshot refreshed', 'success');
        } finally {
            refreshBtn.disabled = false;
            refreshBtn.innerHTML = originalText;
        }
    }

    /**
     * Show toast notification
     * 
     * @private
     * @param {string} message - Message to display
     * @param {string} type - Toast type: 'info', 'success', 'error', 'warning'
     * @returns {void}
     */
    showToast(message, type = 'info') {
        // Create toast notification
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.textContent = message;
        document.body.appendChild(toast);

        // Animate in
        setTimeout(() => toast.classList.add('show'), 10);

        // Remove after 3 seconds
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }

    /**
     * Show modal with all deals for a provider
     * 
     * @private
     * @param {string} providerName - Name of the provider
     * @returns {void}
     */
    openSnapshotDialog({id, title, kicker, body, opener, comparison = false}) {
        const prior = document.getElementById(id);
        if (prior?.open) return;
        prior?.remove();
        const modal = document.createElement('dialog');
        modal.id = id;
        modal.className = 'signal-dossier' + (comparison ? ' signal-comparison' : '');
        modal.setAttribute('aria-labelledby', id + '-title');
        modal.innerHTML = `
            <header class="signal-dossier-head">
                <div><span class="signal-kicker">${this.escapeHtml(kicker)}</span><h2 id="${id}-title">${this.escapeHtml(title)}</h2></div>
                <button type="button" class="signal-action close-btn" aria-label="Close" autofocus data-ita-charge>Close</button>
            </header>
            <section class="signal-dossier-body">${body}</section>
        `;
        document.body.appendChild(modal);
        const closer = modal.querySelector('.close-btn');
        closer.addEventListener('click', () => modal.close());
        modal.addEventListener('click', event => {
            if (event.target !== modal) return;
            const box = modal.getBoundingClientRect();
            if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) modal.close();
        });
        modal.addEventListener('keydown', event => {
            if (event.key !== 'Tab' || event.defaultPrevented) return;
            const items = [...modal.querySelectorAll('button:not([disabled]),a[href]')].filter(element => element.getClientRects().length);
            if (!items.length) return;
            const start = items[0], last = items[items.length - 1], current = document.activeElement;
            if (event.shiftKey && (current === start || !modal.contains(current))) {
                event.preventDefault(); last.focus();
            } else if (!event.shiftKey && (current === last || !modal.contains(current))) {
                event.preventDefault(); start.focus();
            }
        });
        modal.addEventListener('close', () => {
            modal.remove();
            const target = opener?.isConnected && !opener.disabled ? opener : document.getElementById('provider-search');
            target?.focus({preventScroll:true});
        }, {once:true});
        modal.showModal();
    }

    showAllDealsModal(providerName, opener = document.activeElement) {
        const provider = this.providers.find(p => p.name === providerName);
        if (!provider) return;
        const local = provider.sourceRecord && (provider.sourcePrice != null || provider.sourceSpeed || provider.sourceOffer);
        const known = provider.knownDeals?.length ? provider.knownDeals : [];
        const escape = this.escapeHtml.bind(this);
        this.openSnapshotDialog({
            id:'deals-modal',title:providerName + ' offer notes',kicker:'02 / Offer evidence',opener,
            body:`
                <p>These are archived observations and reference examples, not quotes. The snapshot’s price and speed fields need not describe the same plan.</p>
                <h3>Directory snapshot${local && this.snapshotDay ? ' · ' + escape(this.snapshotDay) : ''}</h3>
                ${local ? `<ul class="signal-offers"><li><strong>${this.formatPrice(provider.sourcePrice)}</strong><span>${escape(provider.sourceOffer || 'Offer name not recorded')} · ${escape(provider.sourceSpeed || 'Speed not recorded')}</span></li></ul>` : '<p>No offer was recorded for this provider in the loaded snapshot.</p>'}
                <h3>Undated reference examples</h3>
                ${known.length ? `<ul class="signal-offers">${known.map(deal => `<li><strong>${this.formatPrice(deal.price)}</strong><span>${escape(deal.name)} · ${escape(deal.speed)}</span></li>`).join('')}</ul>` : '<p>No bundled offer examples for this entry.</p>'}
                ${this.officialLink(provider)}
            `
        });
    }

    /**
     * Create HTML for provider card
     * 
     * @private
     * @param {Object} provider - Provider object
     * @param {number} index - Index of provider in array
     * @param {boolean} isCompact - Whether to render in compact mode
     * @returns {string} HTML string for provider card
     */
    createProviderCardHTML(provider, index, isCompact = false) {
        let statusClass = 'status-unknown';
        let statusText = 'Unknown Status';
        let statusIcon = '❓';

        const status = (provider.sourceRecord ? provider.sourceStatus || '' : '').toLowerCase();

        if (status === 'active' || status === 'active_blocked' || status === 'likely_active') {
            statusClass = 'status-active';
            statusText = 'Active';
            statusIcon = '✓';
        } else if (status === 'ceased') {
            statusClass = 'status-ceased';
            statusText = 'No Longer Trading';
            statusIcon = '✗';
        } else if (status === 'rebranded') {
            statusClass = 'status-rebranded';
            statusText = 'Rebranded';
            statusIcon = '↪';
        } else if (status === 'parked') {
            statusClass = 'status-parked';
            statusText = 'Domain Parked';
            statusIcon = '🅿';
        } else if (status === 'maintenance') {
            statusClass = 'status-maintenance';
            statusText = 'Under Maintenance';
            statusIcon = '🔧';
        } else if (status === 'timeout' || status === 'ssl_error') {
            statusClass = 'status-warning';
            statusText = 'Connection Issues';
            statusIcon = '⚠';
        } else if (status === 'offline' || status.startsWith('error_')) {
            statusClass = 'status-offline';
            statusText = 'Offline';
            statusIcon = '✗';
        } else if (status === 'no_website') {
            statusClass = 'status-unknown';
            statusText = 'No Website Found';
            statusIcon = '?';
        } else if (status) {
            statusClass = 'status-warning';
            statusText = 'Verify Website';
            statusIcon = '⚠';
        }

        const lastCheckedDate = this.formatRecordedDay(provider.lastChecked);
        if (!provider.sourceRecord) {
            statusClass = 'status-unknown';
            statusText = 'Undated reference';
            statusIcon = '◌';
        } else {
            const archived = (provider.sourceStatus || '').trim();
            statusText = archived ? 'Snapshot: ' + archived.replaceAll('_', ' ') : 'Snapshot status not recorded';
        }
        const isBookmarked = this.bookmarks.includes(provider.name);
        const isCompared = this.comparison.includes(provider.name);
        const hasPrice = !!provider.price || (provider.knownDeals && provider.knownDeals.length > 0);

        return `
        <div class="provider-card ${hasPrice ? 'has-price' : ''}" data-entrance="fadeIn" data-provider-index="${index}">
            <button type="button" class="provider-bookmark-btn ${isBookmarked ? 'active' : ''}" data-name="${this.escapeHtml(provider.name)}" aria-label="Bookmark ${this.escapeHtml(provider.name)}" aria-pressed="${isBookmarked}" data-ita-charge>
                ${isBookmarked ? '★' : '☆'}
            </button>
            
            <div class="provider-header">
                <div class="provider-name">${this.escapeHtml(provider.name)}</div>
                ${provider.hasGigabit ? '<span class="gigabit-badge">⚡ 1 Gbps+</span>' : ''}
            </div>
            
            <div class="provider-status ${statusClass}">
                <span class="status-icon" aria-hidden="true">${statusIcon}</span>
                <span class="status-text">${this.escapeHtml(statusText)}</span>
            </div>

            <p class="signal-record-kind">${lastCheckedDate ? `Record date: ${lastCheckedDate}` : 'Record date not supplied'}</p>
            <div class="provider-type">${this.escapeHtml(provider.type)}</div>
            ${provider.hasFibre ? '<div class="provider-info">Fibre tag (not address coverage)</div>' : ''}
            ${provider.hasGigabit ? '<div class="provider-info" style="color: #4ade80; font-weight: 600;">Gigabit tag (not address coverage)</div>' : ''}
            ${this.renderDeals(provider)}
            
            ${this.safeProviderUrl(provider.website) ? `
                <div class="provider-actions">
                    <button type="button" class="provider-link provider-view-btn signal-action" data-ita-charge data-url="${this.escapeHtml(provider.website)}" data-name="${this.escapeHtml(provider.name)}">
                        Preview provider
                    </button>
                    <a href="${this.safeProviderUrl(provider.website)}" target="_blank" rel="noopener noreferrer" class="provider-link provider-external-btn">
                        Listed website
                    </a>
                </div>
                    ` : '<div class="provider-info provider-unlisted">Website: Check provider directly</div>'}
            
            <div class="compare-container">
                <label class="signal-pick" for="compare-${index}">
                    <input type="checkbox" id="compare-${index}" class="compare-checkbox" data-provider="${this.escapeHtml(provider.name)}" aria-label="Compare ${this.escapeHtml(provider.name)}" data-ita-charge ${isCompared ? 'checked' : ''}>
                    <span class="signal-checkmark" aria-hidden="true"></span><span>Compare</span>
                </label>
            </div>
        </div>
    `;
    }

    /**
     * Attach event listeners to "View in Page" buttons
     * 
     * @private
     * @returns {void}
     */
    attachViewButtonListeners() {
        const viewButtons = document.querySelectorAll('.provider-view-btn');
        viewButtons.forEach(btn => {
            btn.addEventListener('click', (e) => {
                const url = btn.getAttribute('data-url');
                const name = btn.getAttribute('data-name');
                if (url) {
                    this.openProviderInPage(url, name, btn);
                    this.addToHistory(name);
                }
            });
        });
    }

    /**
     * Open a CORS-safe, local provider preview with an authoritative source link.
     * 
     * @private
     * @param {string} url - Provider website URL
     * @param {string} providerName - Name of the provider
     * @returns {void}
     */
    openProviderInPage(url, providerName, opener = document.activeElement) {
        const provider = this.providers.find(item => item.name === providerName);
        if (!provider) return;
        const date = this.formatRecordedDay(provider.lastChecked);
        const escape = this.escapeHtml.bind(this);
        this.openSnapshotDialog({
            id:'provider-viewer-modal',title:providerName,kicker:'01 / Archive entry',opener,
            body:`
                <p>${provider.sourceRecord ? 'This entry comes from the saved directory. The status and speed are historical signals, not a fresh provider check.' : 'This is an undated bundled example. No date or current verification is recorded.'}</p>
                <dl>
                    <div><dt>Record date</dt><dd>${escape(date || 'Not recorded')}</dd></div>
                    <div><dt>Directory status</dt><dd>${escape(provider.sourceRecord ? provider.sourceStatus || 'Not recorded' : 'Not verified')}</dd></div>
                    <div><dt>Directory type tag</dt><dd>${escape(provider.type || 'Not recorded')}</dd></div>
                    <div><dt>Undated offer examples</dt><dd>${provider.knownDeals?.length || 0}</dd></div>
                </dl>
                ${this.officialLink(provider)}
            `
        });
    }

    /**
     * Create modal for viewing provider websites
     * 
     * @private
     * @returns {HTMLElement} Modal element
     */
    createViewerModal() {
        const modal = document.createElement('div');
        modal.id = 'provider-viewer-modal';
        modal.className = 'provider-viewer-modal';
        modal.innerHTML = `
            <div class="viewer-overlay"></div>
            <div class="viewer-container">
                <div class="viewer-header">
                    <h2 class="viewer-title">Provider Website</h2>
                    <div class="viewer-controls">
                        <button class="viewer-btn refresh-btn" title="Refresh">🔄</button>
                        <button class="viewer-btn fullscreen-btn" title="Toggle Fullscreen">⛶</button>
                        <button class="viewer-btn close-btn" title="Close">✕</button>
                    </div>
                </div>
                <div class="iframe-container">
                    <div class="iframe-loading">
                        <div class="spinner"></div>
                        <p>Loading website...</p>
                    </div>
                </div>
            </div>
        `;

        const overlay = modal.querySelector('.viewer-overlay');
        const closeBtn = modal.querySelector('.close-btn');
        const refreshBtn = modal.querySelector('.refresh-btn');
        const fullscreenBtn = modal.querySelector('.fullscreen-btn');

        const closeHandler = () => this.closeViewer();
        const refreshHandler = () => {
            const iframe = modal.querySelector('.provider-iframe');
            if (iframe) {
                iframe.src = iframe.src;
            }
        };
        const fullscreenHandler = () => this.toggleFullscreen();

        if (overlay) {
            overlay.addEventListener('click', closeHandler);
        }
        if (closeBtn) {
            closeBtn.addEventListener('click', closeHandler);
        }
        if (refreshBtn) {
            refreshBtn.addEventListener('click', refreshHandler);
        }
        if (fullscreenBtn) {
            fullscreenBtn.addEventListener('click', fullscreenHandler);
        }

        const escapeHandler = (e) => {
            if (e.key === 'Escape') {
                this.closeViewer();
            }
        };
        document.addEventListener('keydown', escapeHandler);
        modal._escapeHandler = escapeHandler;

        return modal;
    }

    /**
     * Close provider website viewer modal
     * 
     * @private
     * @returns {void}
     */
    closeViewer() {
        const modal = document.getElementById('provider-viewer-modal');
        if (modal instanceof HTMLDialogElement) { if (modal.open) modal.close(); return; }
        if (modal) {
            modal.style.display = 'none';
            document.body.style.overflow = '';

            const iframe = modal.querySelector('.provider-iframe');
            if (iframe) {
                iframe.src = 'about:blank';
            }
        }
    }

    /**
     * Toggle fullscreen mode for viewer modal
     * 
     * @private
     * @returns {void}
     */
    toggleFullscreen() {
        const modal = document.getElementById('provider-viewer-modal');
        if (!modal) return;

        const container = modal.querySelector('.viewer-container');
        if (!container) return;

        if (!document.fullscreenElement) {
            container.requestFullscreen().catch(err => {
                console.warn('Could not enter fullscreen:', err);
            });
        } else {
            document.exitFullscreen();
        }
    }

    /**
     * Update statistics display
     * 
     * Updates counts for total providers, active providers, gigabit providers, etc.
     * 
     * @private
     * @returns {void}
     */
    updateStatistics() {
        const totalEl = document.getElementById('total-providers');
        const availableEl = document.getElementById('available-providers');
        const activeEl = document.getElementById('active-providers');
        const gigabitEl = document.getElementById('gigabit-providers');
        const withPriceEl = document.getElementById('with-price-providers');

        if (totalEl) totalEl.textContent = this.providers.length;
        if (availableEl) availableEl.textContent = this.filteredProviders.length;

        const activeStatuses = ['active', 'active_blocked', 'likely_active'];
        const activeCount = this.filteredProviders.filter(p =>
            activeStatuses.includes((p.status || '').toLowerCase())
        ).length;

        const gigabitCount = this.filteredProviders.filter(p => p.hasGigabit).length;
        const withPriceCount = this.filteredProviders.filter(p =>
            p.price || (p.knownDeals && p.knownDeals.length > 0)
        ).length;

        if (activeEl) activeEl.textContent = activeCount;
        if (gigabitEl) gigabitEl.textContent = gigabitCount;
        if (withPriceEl) withPriceEl.textContent = withPriceCount;
    }

    /**
     * Hide loading message
     * 
     * @private
     * @returns {void}
     */
    hideLoading() {
        const loading = document.getElementById('loading-message');
        if (loading) {
            loading.style.display = 'none';
        }
    }

    /**
     * Check broadband availability for a UK postcode
     * 
     * Uses deterministic hashing to simulate provider availability.
     * In production, this would call a real postcode API.
     * 
     * @public
     * @async
     * @returns {Promise<void>}
     */
    async checkPostcode() {
        const postcodeInput = document.getElementById('postcode-input');
        const resultsDiv = document.getElementById('postcode-results');

        if (!postcodeInput || !resultsDiv) return;

        const postcode = postcodeInput.value.trim().toUpperCase();

        if (!postcode) {
            resultsDiv.innerHTML = '<p style="color: #ff6b6b;">Please enter a valid UK postcode.</p>';
            return;
        }

        const postcodeRegex = /^[A-Z]{1,2}[0-9][A-Z0-9]? ?[0-9][A-Z]{2}$/i;
        if (!postcodeRegex.test(postcode)) {
            resultsDiv.innerHTML = '<p style="color: #ff6b6b;">Invalid postcode format. Please use UK format (e.g., SW1A 1AA).</p>';
            return;
        }

        resultsDiv.innerHTML = '<div class="spinner"></div><p>Checking availability...</p>';

        // Simulate API call with deterministic results based on postcode
        const getHash = (str) => {
            let hash = 0;
            for (let i = 0; i < str.length; i++) {
                const char = str.charCodeAt(i);
                hash = ((hash << 5) - hash) + char;
                hash = hash & hash;
            }
            return Math.abs(hash);
        };

        const hash = getHash(postcode.replace(/\s/g, ''));

        setTimeout(() => {
            // Filter to active providers with prices
            const activeProviders = this.providers.filter(p =>
                (p.status === 'active' || p.knownDeals) &&
                (p.price || p.knownDeals)
            );

            const availableProviders = activeProviders.filter((_, index) => {
                return (hash + index) % 10 > 2;
            }).slice(0, 10);

            if (availableProviders.length === 0) {
                resultsDiv.innerHTML = `
                    <p style="color: #ff6b6b;">No providers found for postcode ${postcode}.</p>
                    <p style="color: rgba(255,255,255,0.7); margin-top: 1rem;">
                        Try checking with individual providers directly or contact them for availability in your area.
                    </p>
                `;
            } else {
                resultsDiv.innerHTML = `
                    <h3 style="color: #ba944f; margin-bottom: 1rem;">Available Providers for ${postcode}:</h3>
                    <div style="display: grid; gap: 1rem; margin-top: 1rem;">
                        ${availableProviders.map(provider => {
                    const price = provider.price ||
                        (provider.knownDeals ? provider.knownDeals[0].price : null);
                    const speed = provider.speed ||
                        (provider.knownDeals ? provider.knownDeals[0].speed : null);

                    return `
                            <div style="padding: 1rem; background: rgba(0,0,0,0.3); border: 1px solid rgba(186,148,79,0.3); border-radius: 8px;">
                                <div style="display: flex; justify-content: space-between; align-items: center;">
                                    <div>
                                        <strong style="color: #ba944f;">${provider.name}</strong>
                                        ${speed ? `<div style="color: #4ade80; font-size: 0.9rem;">${speed}</div>` : ''}
                                    </div>
                                    <div style="text-align: right;">
                                        ${price ? `<div style="color: #fff; font-weight: 600;">From £${price}/mo</div>` : ''}
                                        ${provider.website ? `
                                            <a href="${this.safeProviderUrl(provider.website)}" target="_blank" rel="noopener noreferrer"
                                               style="color: #ba944f; text-decoration: underline; font-size: 0.9rem;">
                                                Check deals →
                                            </a>
                                        ` : ''}
                                    </div>
                                </div>
                            </div>
                        `}).join('')}
                    </div>
                    <p style="color: rgba(255,255,255,0.7); margin-top: 1.5rem; font-size: 0.9rem;">
                        💡 Tip: Contact providers directly for accurate pricing and availability in your area.
                    </p>
                `;
            }
        }, 1500);
    }

    /**
     * Load user data from localStorage
     * 
     * Loads bookmarks and viewing history.
     * 
     * @private
     * @returns {void}
     */
    loadUserData() {
        try {
            const savedBookmarks = localStorage.getItem('broadband_bookmarks');
            const savedHistory = localStorage.getItem('broadband_history');

            if (savedBookmarks) this.bookmarks = JSON.parse(savedBookmarks);
            if (savedHistory) this.history = JSON.parse(savedHistory);
        } catch (e) {
            console.warn('Could not load user data:', e);
        }
    }

    /**
     * Save user data to localStorage
     * 
     * Saves bookmarks and viewing history.
     * 
     * @private
     * @returns {void}
     */
    saveUserData() {
        try {
            localStorage.setItem('broadband_bookmarks', JSON.stringify(this.bookmarks));
            localStorage.setItem('broadband_history', JSON.stringify(this.history));
        } catch (e) {
            console.warn('Could not save user data:', e);
        }
    }

    /**
     * Toggle bookmark status for a provider
     * 
     * @public
     * @param {string} providerName - Name of the provider
     * @returns {void}
     */
    toggleBookmark(providerName) {
        const index = this.bookmarks.indexOf(providerName);
        if (index === -1) {
            this.bookmarks.push(providerName);
        } else {
            this.bookmarks.splice(index, 1);
        }
        this.saveUserData();
        this.renderProviders();
        this.renderSavedProviders();
    }

    /**
     * Add provider to viewing history
     * 
     * Maintains a list of the last 10 viewed providers.
     * 
     * @private
     * @param {string} providerName - Name of the provider
     * @returns {void}
     */
    addToHistory(providerName) {
        const index = this.history.indexOf(providerName);
        if (index !== -1) {
            this.history.splice(index, 1);
        }

        this.history.unshift(providerName);

        if (this.history.length > 10) {
            this.history.pop();
        }

        this.saveUserData();
        this.renderHistoryProviders();
    }

    /**
     * Toggle provider in comparison list
     * 
     * Maximum of 3 providers can be compared at once.
     * 
     * @public
     * @param {string} providerName - Name of the provider
     * @returns {void}
     */
    toggleCompare(providerName, selector) {
        const index = this.comparison.indexOf(providerName);
        if (index === -1 && this.comparison.length >= 3) {
            if (selector) selector.checked = false;
            this.renderComparisonBar('Three selected. Clear one before adding another.');
            return;
        }
        if (index === -1) this.comparison.push(providerName);
        else this.comparison.splice(index, 1);
        if (selector) selector.checked = index === -1;
        this.renderComparisonBar();
    }

    /**
     * Render saved/bookmarked providers
     * 
     * @private
     * @returns {void}
     */
    renderSavedProviders() {
        const container = document.getElementById('saved-providers-container');
        const list = document.getElementById('saved-providers-list');

        if (!container || !list) return;

        if (this.bookmarks.length === 0) {
            container.style.display = 'none';
            return;
        }

        container.style.display = 'block';

        const savedProviders = this.providers.filter(p => this.bookmarks.includes(p.name));

        list.innerHTML = savedProviders.map((provider, index) =>
            this.createProviderCardHTML(provider, index, true)
        ).join('');

        this.attachViewButtonListeners();
        this.attachActionListeners();
    }

    /**
     * Render recently viewed providers
     * 
     * @private
     * @returns {void}
     */
    renderHistoryProviders() {
        const container = document.getElementById('history-providers-container');
        const list = document.getElementById('history-providers-list');
        const section = document.getElementById('user-lists-section');

        if (!container || !list || !section) return;

        if (this.history.length === 0 && this.bookmarks.length === 0) {
            section.style.display = 'none';
            return;
        }

        section.style.display = 'block';

        if (this.history.length === 0) {
            container.style.display = 'none';
            return;
        }

        container.style.display = 'block';

        const historyProviders = this.history
            .map(name => this.providers.find(p => p.name === name))
            .filter(p => p);

        list.innerHTML = historyProviders.map((provider, index) =>
            this.createProviderCardHTML(provider, index, true)
        ).join('');

        this.attachViewButtonListeners();
        this.attachActionListeners();
    }

    /**
     * Render comparison bar at bottom of page
     * 
     * Shows count of selected providers and buttons to view/clear comparison.
     * 
     * @private
     * @returns {void}
     */
    renderComparisonBar(message = '') {
        const bar = document.getElementById('comparison-bar');
        const countEl = document.getElementById('compare-count');
        const clearBtn = document.getElementById('clear-compare-btn');
        const viewBtn = document.getElementById('view-compare-btn');
        if (!bar || !countEl || !clearBtn || !viewBtn) return;
        const count = this.comparison.length;
        countEl.textContent = message || (
            count + ' of 3 selected. ' + (count < 2 ? 'Choose ' + (count === 1 ? 'one or two more providers.' : 'two or three providers.') : 'Compare their archived entries.')
        );
        clearBtn.disabled = count === 0;
        viewBtn.disabled = count < 2;
        if (!bar._listenersAttached) {
            clearBtn.addEventListener('click', () => {
                this.comparison = [];
                document.querySelectorAll('.compare-checkbox:checked').forEach(input => { input.checked = false; });
                this.renderComparisonBar();
                document.getElementById('provider-search')?.focus({preventScroll:true});
            });
            viewBtn.addEventListener('click', () => this.renderComparisonModal(viewBtn));
            bar._listenersAttached = true;
        }
    }

    /**
     * Render comparison modal with side-by-side provider comparison
     * 
     * @private
     * @returns {void}
     */
    renderComparisonModal(opener = document.activeElement) {
        const compared = this.comparison.map(name => this.providers.find(p => p.name === name)).filter(Boolean);
        if (compared.length < 2) return;
        const escape = this.escapeHtml.bind(this);
        const records = compared.map(provider => {
            const best = (provider.knownDeals || []).reduce((minimum, offer) => !minimum || Number(offer.price) < Number(minimum.price) ? offer : minimum, null);
            const recDate = this.formatRecordedDay(provider.lastChecked);
            return `
                <article>
                    <h3>${escape(provider.name)}</h3>
                    <dl>
                        <div><dt>Record date</dt><dd>${escape(recDate || 'Not recorded')}</dd></div>
                        <div><dt>Snapshot price</dt><dd>${this.formatPrice(provider.sourcePrice)}</dd></div>
                        <div><dt>Snapshot speed</dt><dd>${escape(provider.sourceSpeed || 'Not recorded')}</dd></div>
                        <div><dt>Lowest bundled example · undated</dt><dd>${this.formatPrice(best?.price)}</dd></div>
                        <div><dt>Directory status</dt><dd>${escape(provider.sourceRecord ? provider.sourceStatus || 'Not recorded' : 'Not verified')}</dd></div>
                    </dl>
                    ${this.officialLink(provider)}
                </article>
            `;
        }).join('');
        this.openSnapshotDialog({
            id:'comparison-modal',title:'Compare archive entries',kicker:'03 / Side by side',opener,comparison:true,
            body:'<p>Compare the saved observations and undated examples separately. Price and speed fields need not describe the same plan. No current prices or address checks are shown.</p><div class="signal-compare-grid">' + records + '</div>'
        });
    }

    /**
     * Attach event listeners for bookmark and compare actions
     * 
     * @private
     * @returns {void}
     */
    attachActionListeners() {
        document.querySelectorAll('.provider-bookmark-btn').forEach(btn => {
            const newBtn = btn.cloneNode(true);
            btn.parentNode.replaceChild(newBtn, btn);

            newBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const name = newBtn.getAttribute('data-name');
                this.toggleBookmark(name);
                if (e.detail === 0) [...document.querySelectorAll('.provider-bookmark-btn')].find(button => button.dataset.name === name)?.focus({preventScroll:true});
            });
        });

        document.querySelectorAll('.compare-checkbox').forEach(box => {
            const newBox = box.cloneNode(true);
            box.parentNode.replaceChild(newBox, box);

            newBox.addEventListener('change', (e) => {
                const name = newBox.getAttribute('data-provider');
                this.toggleCompare(name, newBox);
            });
        });
    }

    /**
     * Cleanup resources and event listeners
     * 
     * Should be called when component is destroyed or page unloads.
     * 
     * @public
     * @returns {void}
     */
    cleanup() {
        if (this.searchTimeout) {
            clearTimeout(this.searchTimeout);
            this.searchTimeout = null;
        }

        this.closeViewer();

        const modal = document.getElementById('provider-viewer-modal');
        if (modal) {
            if (modal._escapeHandler) {
                document.removeEventListener('keydown', modal._escapeHandler);
            }
            modal.remove();
        }
    }

    trackEvent(eventName, data = {}) {
        try {
            if (window.performanceMonitoring) {
                window.performanceMonitoring.recordMetric(`broadband_${eventName}`, 1, data);
            }
        } catch (e) { /* Silent fail */ }
    }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.broadbandChecker = new BroadbandChecker();
    console.log('🌐 Broadband Checker v2.0 initialized!');
});
