
module.exports = async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-api-key");

    if (req.method === "OPTIONS") {
        return res.status(200).end();
    }

    if (req.method !== "POST") {
        return res.status(405).json({
            status: "error",
            message: "Method not allowed"
        });
    }

    const API_KEY = process.env.API_KEY || "";

    if (API_KEY && req.headers["x-api-key"] !== API_KEY) {
        return res.status(401).json({
            status: "error",
            message: "Unauthorized"
        });
    }

    const embed = req.body?.url;

    try {
        const parsed = new URL(embed);

        if (
            parsed.protocol !== "https:" ||
            parsed.hostname !== "desustream.net"
        ) {
            throw new Error("Invalid embed URL");
        }
    } catch {
        return res.status(400).json({
            status: "error",
            message: "URL embed tidak valid"
        });
    }

    let browser;

    try {
        // Dynamic import Chromium
        const chromiumModule = await import("@sparticuz/chromium");
        const chromium = chromiumModule.default ?? chromiumModule;

        // Dynamic import Puppeteer
        const puppeteerModule = await import("puppeteer-core");
        const puppeteer = puppeteerModule.default ?? puppeteerModule;

        // Launch browser
        browser = await puppeteer.launch({
            args: chromium.args,
            executablePath: await chromium.executablePath(),
            headless: true
        });

        const page = await browser.newPage();
        const found = new Set();

        const isVideo = (url, type = "") =>
            /\.mp4(?:$|[?#])/i.test(url) ||
            type.toLowerCase().includes("video/mp4");

        // Detect video requests
        page.on("request", request => {
            const url = request.url();

            if (isVideo(url)) {
                found.add(url);
            }
        });

        // Detect video responses
        page.on("response", response => {
            const url = response.url();
            const type = response.headers()["content-type"] || "";

            if (isVideo(url, type)) {
                found.add(url);
            }
        });

        // Open embed page
        await page.goto(embed, {
            waitUntil: "domcontentloaded",
            timeout: 20000
        });

        // Wait for video requests
        await new Promise(resolve => setTimeout(resolve, 10000));

        const videos = [...found];

        return res.status(200).json({
            status: videos.length ? "success" : "not_found",
            embed,
            count: videos.length,
            videos
        });

    } catch (error) {
        console.error("EXTRACT ERROR:", error);

        return res.status(500).json({
            status: "error",
            message: error.message
        });

    } finally {
        if (browser) {
            await browser.close().catch(console.error);
        }
    }
};
