import {defineConfig} from 'vitest/config';
import {playwright} from "@vitest/browser-playwright";

export default defineConfig({
    test: {
        globals: true,            // lets you use describe/it/expect without importing
        include: ['static/tests/**/*.{test,spec}.js'], // where your tests live
        watch: true,               // allows intelligent file watching

        browser: {
            provider: playwright(),
            enabled: false,
            instances: [
                { browser: 'chromium' },
            ],
        },
    }
});
