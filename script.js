const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const CACHE_TIME = 30 * 60 * 1000;
const CACHE_PREFIX = "weather-cache-";
const RECENT_KEY = "weather-recent-cities";
const UNIT_KEY = "weather-temperature-unit";

const weatherCodes = {
    0: { text: "صاف", icon: "☀️" },
    1: { text: "کمی ابری", icon: "🌤️" },
    2: { text: "کمی ابری", icon: "⛅" },
    3: { text: "ابری", icon: "☁️" },
    45: { text: "مه", icon: "🌫️" },
    48: { text: "مه", icon: "🌫️" },
    51: { text: "نم‌نم باران", icon: "🌦️" },
    53: { text: "نم‌نم باران", icon: "🌦️" },
    55: { text: "نم‌نم باران", icon: "🌧️" },
    56: { text: "نم‌نم باران", icon: "🌧️" },
    57: { text: "نم‌نم باران", icon: "🌧️" },
    61: { text: "باران", icon: "🌧️" },
    63: { text: "باران", icon: "🌧️" },
    65: { text: "باران", icon: "🌧️" },
    66: { text: "باران", icon: "🌧️" },
    67: { text: "باران", icon: "🌧️" },
    71: { text: "برف", icon: "🌨️" },
    73: { text: "برف", icon: "🌨️" },
    75: { text: "برف", icon: "❄️" },
    77: { text: "برف", icon: "❄️" },
    80: { text: "رگبار باران", icon: "🌦️" },
    81: { text: "رگبار باران", icon: "🌧️" },
    82: { text: "رگبار باران", icon: "⛈️" },
    85: { text: "رگبار برف", icon: "🌨️" },
    86: { text: "رگبار برف", icon: "❄️" },
    95: { text: "رعد و برق", icon: "⛈️" },
    96: { text: "رعد و برق", icon: "⛈️" },
    99: { text: "رعد و برق", icon: "⛈️" }
};

const elements = {
    form: document.getElementById("search-form"),
    input: document.getElementById("city-input"),
    searchButton: document.getElementById("search-button"),
    searchButtonLabel: document.getElementById("search-button-label"),
    status: document.getElementById("status-message"),
    cityResults: document.getElementById("city-results"),
    cityOptions: document.getElementById("city-options"),
    recentSection: document.getElementById("recent-section"),
    recentCities: document.getElementById("recent-cities"),
    weatherSection: document.getElementById("weather-section"),
    currentWeather: document.getElementById("current-weather"),
    cityName: document.getElementById("city-name"),
    cityRegion: document.getElementById("city-region"),
    currentIcon: document.getElementById("current-icon"),
    currentDescription: document.getElementById("current-description"),
    currentTemperature: document.getElementById("current-temperature"),
    currentUnit: document.getElementById("current-unit"),
    apparentTemperature: document.getElementById("apparent-temperature"),
    currentHumidity: document.getElementById("current-humidity"),
    currentWind: document.getElementById("current-wind"),
    weatherSource: document.getElementById("weather-source"),
    unitToggle: document.getElementById("unit-toggle"),
    forecastGrid: document.getElementById("forecast-grid")
};

const state = {
    unit: readStorage(UNIT_KEY, "C") === "F" ? "F" : "C",
    city: null,
    weather: null,
    sourceText: "",
    isStale: false
};

// مقدار ذخیره‌شده را می‌خواند و در صورت خراب بودن داده‌ها مقدار پیش‌فرض را برمی‌گرداند.
function readStorage(key, fallback) {
    try {
        const savedValue = localStorage.getItem(key);
        return savedValue === null ? fallback : JSON.parse(savedValue);
    } catch (error) {
        return fallback;
    }
}

// اطلاعات را در حافظه مرورگر نگه می‌دارد.
function writeStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
        return false;
    }
    return true;
}

// تفاوت شکل نوشتن حروف فارسی و عربی را برای مقایسه نام شهرها یکسان می‌کند.
function normalizeText(value) {
    return String(value || "")
        .trim()
        .toLocaleLowerCase("fa-IR")
        .replace(/ي/g, "ی")
        .replace(/ك/g, "ک");
}

// عددها را با رقم‌های فارسی نمایش می‌دهد.
function formatNumber(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
        return "—";
    }
    return new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 }).format(Math.round(Number(value)));
}

// دما را بدون درخواست دوباره از سلسیوس به فارنهایت تبدیل می‌کند.
function convertTemperature(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
        return null;
    }
    return state.unit === "F" ? (Number(value) * 9 / 5) + 32 : Number(value);
}

// برای هر کد هوا، توضیح و نماد مناسب را برمی‌گرداند.
function getWeatherInfo(code) {
    return weatherCodes[Number(code)] || { text: "نامشخص", icon: "🌡️" };
}

// آدرس جستجوی شهر را با پارامترهای لازم می‌سازد.
function makeGeocodingUrl(cityName) {
    const params = new URLSearchParams({
        name: cityName,
        count: "5",
        language: "fa"
    });
    return `${GEOCODING_URL}?${params.toString()}`;
}

// آدرس دریافت هوای فعلی و پیش‌بینی هفت روز را می‌سازد.
function makeForecastUrl(city) {
    const params = new URLSearchParams({
        latitude: String(city.latitude),
        longitude: String(city.longitude),
        current: "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day",
        daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        timezone: "auto",
        forecast_days: "7"
    });
    return `${FORECAST_URL}?${params.toString()}`;
}

// درخواست را می‌فرستد و خطاهای پاسخ سرویس را هم بررسی می‌کند.
async function requestJson(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error("پاسخ سرویس با خطا همراه بود.");
    }
    return response.json();
}

// کلید حافظه موقت را از مختصات شهر می‌سازد، نه عبارتی که کاربر جستجو کرده است.
function getCacheKey(city) {
    const latitude = Number(city.latitude).toFixed(4);
    const longitude = Number(city.longitude).toFixed(4);
    return `${CACHE_PREFIX}${latitude}-${longitude}`;
}

// اطلاعات ذخیره‌شده شهر را از حافظه موقت می‌خواند.
function getWeatherCache(city) {
    const cached = readStorage(getCacheKey(city), null);
    if (!cached || !cached.weather || !cached.timestamp) {
        return null;
    }
    return cached;
}

// پاسخ جدید سرویس را همراه زمان دریافت آن ذخیره می‌کند.
function saveWeatherCache(city, weather) {
    writeStorage(getCacheKey(city), {
        timestamp: Date.now(),
        weather: weather
    });
}

// فهرست پنج شهر آخری را که کاربر دیده است برمی‌گرداند.
function getRecentCities() {
    const cities = readStorage(RECENT_KEY, []);
    return Array.isArray(cities) ? cities : [];
}

// شهر جدید را به ابتدای فهرست اضافه می‌کند و موارد تکراری را کنار می‌گذارد.
function saveRecentCity(city) {
    const recentCity = {
        id: city.id || null,
        name: city.name,
        admin1: city.admin1 || "",
        country: city.country || "",
        latitude: Number(city.latitude),
        longitude: Number(city.longitude),
        query: city.query || city.name
    };

    const otherCities = getRecentCities().filter((item) => {
        return getCacheKey(item) !== getCacheKey(recentCity);
    });

    writeStorage(RECENT_KEY, [recentCity, ...otherCities].slice(0, 5));
    renderRecentCities();
}

// دکمه‌های شهرهای اخیر را از اطلاعات ذخیره‌شده می‌سازد.
function renderRecentCities() {
    const cities = getRecentCities();
    elements.recentCities.replaceChildren();
    elements.recentSection.hidden = cities.length === 0;

    cities.forEach((city) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "recent-city";
        button.textContent = city.name;
        button.addEventListener("click", () => showWeatherForCity(city));
        elements.recentCities.appendChild(button);
    });
}

// متن‌های دریافتی را قبل از قرار دادن داخل HTML ایمن می‌کند.
function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => {
        const characters = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };
        return characters[character];
    });
}

// گزینه‌های انتخاب شهر را همراه استان و کشور نشان می‌دهد.
function renderCityChoices(cities, query) {
    elements.cityOptions.replaceChildren();
    elements.cityResults.hidden = false;

    cities.forEach((result) => {
        const city = {
            id: result.id,
            name: result.name,
            admin1: result.admin1 || "",
            country: result.country || "",
            latitude: Number(result.latitude),
            longitude: Number(result.longitude),
            query: query
        };

        const details = [city.admin1, city.country].filter(Boolean).join("، ");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "city-option";
        button.innerHTML = `
            <span>
                <span class="city-option-name">${escapeHtml(city.name)}</span>
                <span class="city-option-details">${escapeHtml(details || "موقعیت جغرافیایی")}</span>
            </span>
            <span class="city-option-arrow" aria-hidden="true">←</span>
        `;
        button.addEventListener("click", () => showWeatherForCity(city));
        elements.cityOptions.appendChild(button);
    });
}

// فاصله زمانی دریافت اطلاعات را برای پیام حافظه موقت محاسبه می‌کند.
function getCacheAge(timestamp) {
    const minutes = Math.max(1, Math.floor((Date.now() - timestamp) / 60000));
    return `${formatNumber(minutes)} دقیقه پیش`;
}

// پیام‌های راهنما و خطا را در خود صفحه نمایش می‌دهد.
function showMessage(message, type = "loading") {
    elements.status.textContent = message;
    elements.status.className = `status-message ${type}`;
    elements.status.hidden = false;
}

// پیام قبلی را از صفحه برمی‌دارد.
function clearMessage() {
    elements.status.textContent = "";
    elements.status.hidden = true;
    elements.status.className = "status-message";
}

// هنگام انتظار، دکمه جستجو و گزینه‌های انتخاب شهر را غیرفعال می‌کند.
function setBusy(isBusy) {
    elements.searchButton.disabled = isBusy;
    elements.input.disabled = isBusy;
    elements.searchButtonLabel.textContent = isBusy ? "در حال دریافت..." : "جستجوی شهر";

    document.querySelectorAll(".city-option, .recent-city").forEach((button) => {
        button.disabled = isBusy;
    });
}

// نام روز هفته را از تاریخ سرویس به فارسی تبدیل می‌کند.
function getPersianWeekday(date, index) {
    if (index === 0) {
        return "امروز";
    }
    return new Date(`${date}T12:00:00`).toLocaleDateString("fa-IR", {
        weekday: "long"
    });
}

// کارت وضعیت فعلی شهر را با توجه به اطلاعات دریافتی پر می‌کند.
function renderCurrentWeather(city, weather) {
    const current = weather.current;
    const info = getWeatherInfo(current.weather_code);
    const isNight = Number(current.is_day) === 0;
    const unit = state.unit === "C" ? "°C" : "°F";
    const temperature = convertTemperature(current.temperature_2m);
    const apparent = convertTemperature(current.apparent_temperature);
    const locationParts = [city.admin1, city.country].filter(Boolean);

    elements.cityName.textContent = city.name;
    elements.cityRegion.textContent = locationParts.join("، ") || city.country || "";
    elements.currentIcon.textContent = info.icon;
    elements.currentDescription.textContent = info.text;
    elements.currentTemperature.textContent = formatNumber(temperature);
    elements.currentUnit.textContent = unit;
    elements.apparentTemperature.textContent = `دمای احساسی: ${formatNumber(apparent)} ${unit}`;
    elements.currentHumidity.textContent = `${formatNumber(current.relative_humidity_2m)}٪`;
    elements.currentWind.textContent = `${formatNumber(current.wind_speed_10m)} کیلومتر بر ساعت`;

    elements.currentWeather.classList.toggle("night", isNight);
    elements.currentWeather.classList.toggle("day", !isNight);
}

// کارت‌های پیش‌بینی هفت روز را از آرایه‌های بخش daily می‌سازد.
function renderForecast(weather) {
    const daily = weather.daily;
    const unitMark = state.unit === "C" ? "°C" : "°F";
    elements.forecastGrid.replaceChildren();

    daily.time.slice(0, 7).forEach((date, index) => {
        const info = getWeatherInfo(daily.weather_code[index]);
        const maximum = convertTemperature(daily.temperature_2m_max[index]);
        const minimum = convertTemperature(daily.temperature_2m_min[index]);
        const rainChance = daily.precipitation_probability_max[index];
        const rainText = rainChance === null || rainChance === undefined ? "—" : `${formatNumber(rainChance)}٪`;

        const card = document.createElement("article");
        card.className = "forecast-card";
        card.innerHTML = `
            <div class="forecast-day">${escapeHtml(getPersianWeekday(date, index))}</div>
            <div class="forecast-icon" aria-hidden="true">${info.icon}</div>
            <p class="forecast-description">${escapeHtml(info.text)}</p>
            <div class="forecast-temperatures">
                <span class="forecast-high">${formatNumber(maximum)}${unitMark}</span>
                <span class="forecast-low">${formatNumber(minimum)}${unitMark}</span>
            </div>
            <div class="forecast-rain"><span aria-hidden="true">💧</span><span>بارش</span><strong>${rainText}</strong></div>
        `;
        elements.forecastGrid.appendChild(card);
    });
}

// اطلاعات انتخاب‌شده را در کارت اصلی و پیش‌بینی هفت روز نمایش می‌دهد.
function renderWeather(city, weather, sourceText, isStale = false) {
    state.city = city;
    state.weather = weather;
    state.sourceText = sourceText;
    state.isStale = isStale;

    renderCurrentWeather(city, weather);
    renderForecast(weather);

    elements.weatherSource.textContent = sourceText;
    elements.weatherSource.classList.toggle("stale", isStale);
    elements.unitToggle.textContent = state.unit === "C" ? "نمایش با °F" : "نمایش با °C";
    elements.weatherSection.hidden = false;
}

// اطلاعات آب‌وهوای شهر را ابتدا از حافظه موقت و در صورت نیاز از سرویس می‌گیرد.
async function showWeatherForCity(city) {
    clearMessage();
    elements.cityResults.hidden = true;
    if (!state.city || getCacheKey(state.city) !== getCacheKey(city)) {
        elements.weatherSection.hidden = true;
    }
    setBusy(true);

    const cached = getWeatherCache(city);
    if (cached && Date.now() - cached.timestamp < CACHE_TIME) {
        renderWeather(
            city,
            cached.weather,
            `از حافظه موقت؛ دریافت شده در ${getCacheAge(cached.timestamp)}`
        );
        saveRecentCity(city);
        setBusy(false);
        return;
    }

    showMessage("در حال دریافت وضعیت هوا...", "loading");

    try {
        const weather = await requestJson(makeForecastUrl(city));
        if (!weather.current || !weather.daily || !Array.isArray(weather.daily.time)) {
            throw new Error("اطلاعات دریافتی کامل نیست.");
        }

        saveWeatherCache(city, weather);
        renderWeather(city, weather, "اطلاعات همین حالا از سرویس هواشناسی دریافت شد.");
        saveRecentCity(city);
        clearMessage();
    } catch (error) {
        if (cached) {
            renderWeather(
                city,
                cached.weather,
                `داده قدیمی؛ آخرین دریافت ${getCacheAge(cached.timestamp)} بود.`,
                true
            );
            showMessage("اتصال به سرویس برقرار نشد؛ اطلاعات ذخیره‌شده نمایش داده شده است.", "warning");
        } else {
            elements.weatherSection.hidden = true;
            showMessage("دریافت وضعیت هوا با مشکل روبه‌رو شد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.", "error");
        }
    } finally {
        setBusy(false);
    }
}

// در صورت قطع بودن سرویس جستجو، شهر قبلی را از فهرست اخیر پیدا می‌کند.
function findRecentCity(query) {
    const normalizedQuery = normalizeText(query);
    return getRecentCities().find((city) => {
        return normalizeText(city.query) === normalizedQuery || normalizeText(city.name) === normalizedQuery;
    }) || null;
}

// فرم را بدون بارگذاری دوباره صفحه اجرا می‌کند و نتیجه جستجوی شهر را بررسی می‌کند.
async function handleSearch(event) {
    event.preventDefault();
    const query = elements.input.value.trim();

    if (!query) {
        showMessage("لطفاً نام شهر را وارد کنید.", "error");
        elements.input.focus();
        return;
    }

    clearMessage();
    elements.cityResults.hidden = true;
    elements.weatherSection.hidden = true;
    setBusy(true);
    showMessage("در حال جستجوی شهر...", "loading");

    try {
        const result = await requestJson(makeGeocodingUrl(query));
        const cities = Array.isArray(result.results) ? result.results : [];

        clearMessage();
        setBusy(false);

        if (cities.length === 0) {
            showMessage("شهری با این نام پیدا نشد.", "error");
            return;
        }

        if (cities.length === 1) {
            const city = {
                ...cities[0],
                latitude: Number(cities[0].latitude),
                longitude: Number(cities[0].longitude),
                query: query
            };
            await showWeatherForCity(city);
            return;
        }

        renderCityChoices(cities, query);
    } catch (error) {
        setBusy(false);
        const recentCity = findRecentCity(query);

        if (recentCity) {
            const cached = getWeatherCache(recentCity);
            if (cached) {
                const isStale = Date.now() - cached.timestamp >= CACHE_TIME;
                const sourceText = isStale
                    ? `داده قدیمی؛ آخرین دریافت ${getCacheAge(cached.timestamp)} بود.`
                    : `از حافظه موقت؛ دریافت شده در ${getCacheAge(cached.timestamp)}`;
                renderWeather(recentCity, cached.weather, sourceText, isStale);
                showMessage("سرویس جستجو در دسترس نیست؛ اطلاعات ذخیره‌شده این شهر نمایش داده شد.", "warning");
                return;
            }
        }

        showMessage("جستجوی شهر انجام نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.", "error");
    }
}

// بین دو واحد دما جابه‌جا می‌شود و انتخاب کاربر را نگه می‌دارد.
function toggleTemperatureUnit() {
    state.unit = state.unit === "C" ? "F" : "C";
    writeStorage(UNIT_KEY, state.unit);
    elements.unitToggle.textContent = state.unit === "C" ? "نمایش با °F" : "نمایش با °C";

    if (state.city && state.weather) {
        renderWeather(state.city, state.weather, state.sourceText, state.isStale);
    }
}

// رویدادهای فرم و دکمه تغییر واحد را فعال می‌کند.
function initializePage() {
    elements.form.addEventListener("submit", handleSearch);
    elements.unitToggle.addEventListener("click", toggleTemperatureUnit);
    renderRecentCities();
}

initializePage();
