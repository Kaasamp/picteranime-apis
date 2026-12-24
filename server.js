
const express = require("express");
const puppeteer = require("puppeteer");

const app = express();

app.use(express.json({ limit: "10kb" }));

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.API_KEY || "";

const WAIT_TIME = 60000;

function isAllowedEmbed(value) {
    try {
        const url = new URL(value);

        return (
            url.protocol === "https:" &&
            url.hostname === "desustream.net"
        );
    } catch {
        return false;
    }
}

function isVideoUrl(url, contentType = "") {
    return (
        /\.mp4(?:$|[?#])/i.test(url) ||
        contentType.toLowerCase().includes("video/mp4")
    );
}

// API status
app.get("/", (req, res) => {
    res.json({
        status: "online",
        service: "PicterAnime Extractor API",
        version: "2.0.0"
    });
});

// Extract endpoint
app.post("/extract", async (req, res) => {
    if (
        API_KEY &&
        req.headers["x-api-key"] !== API_KEY
    ) {
        return res.status(401).json({
            status: "error",
            message: "Unauthorized"
        });
    }

    const embed = req.body?.url;

    if (!embed || !isAllowedEmbed(embed)) {
        return res.status(400).json({
            status: "error",
            message: "URL embed tidak valid"
        });
    }

    let browser;

    try {
        console.log("[EXTRACT] Opening:", embed);

        browser = await puppeteer.launch({
            headless: true,
            args: [
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--autoplay-policy=no-user-gesture-required"
            ]
        });

        const page = await browser.newPage();

        const found = new Set();

        // Identifikasi request video.
        page.on("request", request => {
            const url = request.url();

            if (isVideoUrl(url)) {
                found.add(url);
                console.log("[REQUEST VIDEO]", url);
            }
        });

        // Identifikasi response video.
        page.on("response", response => {
            const url = response.url();
            const headers = response.headers();

            const contentType =
                headers["content-type"] || "";

            if (isVideoUrl(url, contentType)) {
                found.add(url);
                console.log("[RESPONSE VIDEO]", url);
            }
        });

        page.on("requestfailed", request => {
            console.log(
                "[REQUEST FAILED]",
                request.url(),
                request.failure()?.errorText || ""
            );
        });

        // Buka halaman embed.
        await page.goto(embed, {
            waitUntil: "domcontentloaded",
            timeout: 30000
        });

        console.log("[EXTRACT] Page loaded");

        // Tunggu halaman memuat media.
        await new Promise(resolve =>
            setTimeout(resolve, 15000)
        );

        // Ambil URL video dari elemen HTML.
        const videoSources = await page.evaluate(() => {
            const elements = [
                ...document.querySelectorAll("video"),
                ...document.querySelectorAll("video source")
            ];

            return elements
                .map(element =>
                    element.currentSrc || element.src
                )
                .filter(Boolean);
        });

        videoSources.forEach(url => {
            if (isVideoUrl(url)) {
                found.add(url);
                console.log("[HTML VIDEO]", url);
            }
        });

        // Coba play video yang tersedia secara normal.
        await page.evaluate(() => {
            document.querySelectorAll("video").forEach(video => {
                video.muted = true;
                video.play().catch(() => {});
            });
        });

        // Tunggu request tambahan.
        await new Promise(resolve =>
            setTimeout(resolve, WAIT_TIME - 15000)
        );

        const videos = [...found];

        console.log("[EXTRACT] Found:", videos.length);

        return res.json({
            status: videos.length ? "success" : "not_found",
            embed,
            count: videos.length,
            videos
        });

    } catch (error) {
        console.error("[EXTRACT ERROR]", error);

        return res.status(500).json({
            status: "error",
            message: error.message
        });

    } finally {
        if (browser) {
            await browser.close();
        }
    }
});

// Start server
app.listen(PORT, () => {
    console.log("--------------------------------");
    console.log("PicterAnime Extractor API");
    console.log("Status: ONLINE");
    console.log("Port:", PORT);
    console.log("--------------------------------");
});
