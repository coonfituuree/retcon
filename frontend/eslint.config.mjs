import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const layers = ["app", "widgets", "features", "entities", "shared"];
const layerRules = layers.map((layer, index) => ({
  files: [`src/${layer}/**/*.{ts,tsx}`],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: layers
              .slice(0, layer === "shared" ? index : index + 1)
              .map((name) => `@/${name}/**`),
            message: "Import from lower layers. Use relative paths inside a slice.",
          },
          {
            group: ["@/widgets/*/**", "@/features/*/**", "@/entities/*/**", "@/shared/*/**"],
            message: "Import from the slice's public index.ts.",
          },
        ],
      },
    ],
  },
}));

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  ...layerRules,
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/explicit-member-accessibility": [
        "error",
        { accessibility: "explicit", overrides: { properties: "off", parameterProperties: "off" } },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
