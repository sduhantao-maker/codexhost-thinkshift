/**
 * SPDX-License-Identifier: LGPL-3.0-only
 * Manifest parser and its schema dependencies, copied from BytePioneer-AI/codex-host
 * v0.26.1 (a416aa48), packages/shared-contracts/src/{harness-plugins,desktop-extensions,host-extensions}.ts.
 * These build-time checks do not ship in either browser entry.
 */
import { z } from "zod";

/** Installed plugin identities are portable directory keys, not Native Session IDs. */
export const installedPluginIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u);

export const pluginRelativeResourceSchema = z
  .string()
  .min(1)
  .max(512)
  .refine(
    (value) =>
      !/[\\\u0000:#?]/u.test(value) &&
      !value.startsWith("/") &&
      !value.split("/").some((part) => part === ".." || part === ""),
    "Plugin resources must be relative paths inside the plugin",
  );

export const DESKTOP_EXTENSION_API_VERSION = 1;

export const DESKTOP_EXTENSION_SCREENSHOT_LIMIT = 4;

export const desktopExtensionIdSchema = installedPluginIdSchema;
export const desktopExtensionSlotSchema = z.enum([
  "sidebar.thread-layout",
  "sidebar.thread-badge",
  "appearance.theme",
]);
export type DesktopExtensionSlot = z.infer<typeof desktopExtensionSlotSchema>;

export const desktopExtensionCategorySchema = z.enum([
  "appearance",
  "interface",
  "workflow",
  "analytics",
  "integrations",
  "tools",
]);
export type DesktopExtensionCategory = z.infer<typeof desktopExtensionCategorySchema>;

const extensionName = z.string().trim().min(1).max(128);

export function desktopExtensionScreenshotMimeType(resource: string) {
  switch (resource.match(/\.([^./]+)$/u)?.[1]?.toLowerCase()) {
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    default:
      return undefined;
  }
}

const hasPortableSegments = (resource: string) =>
  resource.split("/").every((segment) => !/[. ]$/u.test(segment));

const imagePathSchema = pluginRelativeResourceSchema.refine(
  (resource) =>
    desktopExtensionScreenshotMimeType(resource) !== undefined && hasPortableSegments(resource),
  "Images must be relative .png, .jpg, .jpeg, or .webp paths with no segments ending in a dot or space",
);

export const desktopExtensionHttpUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .regex(/^https?:\/\/[^/?#\\\s]+/iu, "Expected an HTTP(S) URL")
  .pipe(z.url({ protocol: /^https?$/u }))
  .refine((value) => {
    const { username, password } = new URL(value);
    return !username && !password && !/[\\\s]/u.test(value);
  }, "URL must not contain credentials, backslashes, or whitespace");

function localizedText(text: z.ZodString) {
  return z.strictObject({ en: text, "zh-CN": text });
}

export const desktopExtensionLocalizedTextSchema = localizedText(z.string().trim().min(1));

const categoriesSchema = z
  .array(desktopExtensionCategorySchema)
  .max(desktopExtensionCategorySchema.options.length)
  .refine((categories) => new Set(categories).size === categories.length, "Duplicate categories");
const slotsSchema = z
  .array(desktopExtensionSlotSchema)
  .max(desktopExtensionSlotSchema.options.length)
  .refine((slots) => new Set(slots).size === slots.length, "Duplicate slots");

const settingField = {
  key: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/u),
  label: desktopExtensionLocalizedTextSchema,
  description: desktopExtensionLocalizedTextSchema.optional(),
};
const numericSetting = {
  ...settingField,
  step: z.number().positive().optional(),
  default: z.number().optional(),
};
const settingOption = z.strictObject({
  value: z.string(),
  label: desktopExtensionLocalizedTextSchema,
});
export const desktopExtensionSettingFieldSchema = z
  .discriminatedUnion("type", [
    z.strictObject({
      ...settingField,
      type: z.literal("boolean"),
      default: z.boolean().optional(),
    }),
    z.strictObject({
      ...settingField,
      type: z.literal("string"),
      placeholder: desktopExtensionLocalizedTextSchema.optional(),
      default: z.string().optional(),
    }),
    z.strictObject({
      ...numericSetting,
      type: z.literal("number"),
      min: z.number().optional(),
      max: z.number().optional(),
    }),
    z.strictObject({
      ...numericSetting,
      type: z.literal("range"),
      min: z.number(),
      max: z.number(),
    }),
    z.strictObject({
      ...settingField,
      type: z.literal("select"),
      options: z.array(settingOption).min(1),
      default: z.string().optional(),
    }),
  ])
  .superRefine((field, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (field.type === "number" || field.type === "range") {
      const { min = -Infinity, max = Infinity, default: value } = field;
      if (min > max) issue("max", "Must be at least min");
      if (value !== undefined && (value < min || value > max))
        issue("default", "Must be within min and max");
    } else if (field.type === "select") {
      const values = new Set(field.options.map(({ value }) => value));
      if (values.size !== field.options.length) issue("options", "Duplicate option values");
      if (field.default !== undefined && !values.has(field.default))
        issue("default", "Must match an option value");
    }
  });
export type DesktopExtensionSettingField = z.infer<typeof desktopExtensionSettingFieldSchema>;

const manifestHeader = z
  .object({
    manifestVersion: z.int().positive(),
    id: desktopExtensionIdSchema,
    name: z.union([extensionName, localizedText(extensionName)]),
    version: z.string().min(1).max(128),
    desktopApi: z.int().positive(),
  })
  .passthrough();

export const desktopExtensionManifestSchema = manifestHeader
  .extend({
    manifestVersion: z.literal(1),
    desktopApi: z.literal(DESKTOP_EXTENSION_API_VERSION),
    description: z
      .strictObject({ en: z.string().max(4096), "zh-CN": z.string().max(4096).optional() })
      .optional(),
    author: z.string().trim().min(1).max(128).optional(),
    repository: desktopExtensionHttpUrlSchema.optional(),
    details: z
      .strictObject({ en: z.string().max(16384), "zh-CN": z.string().max(16384).optional() })
      .optional(),
    icon: imagePathSchema.optional(),
    screenshots: z
      .array(imagePathSchema)
      .max(DESKTOP_EXTENSION_SCREENSHOT_LIMIT)
      .refine(
        (screenshots) => new Set(screenshots).size === screenshots.length,
        "Duplicate screenshots",
      )
      .optional(),
    desktop: z
      .strictObject({
        script: pluginRelativeResourceSchema,
        style: pluginRelativeResourceSchema.optional(),
      })
      .optional(),
    backend: z
      .strictObject({ script: pluginRelativeResourceSchema.refine(hasPortableSegments) })
      .optional(),
    slots: slotsSchema.default(() => []),
    settingsSchema: z
      .array(desktopExtensionSettingFieldSchema)
      .max(32)
      .refine(
        (fields) => new Set(fields.map(({ key }) => key)).size === fields.length,
        "Duplicate setting keys",
      )
      .optional(),
    categories: categoriesSchema.optional(),
  })
  .strict()
  .refine(
    (manifest) => manifest.desktop !== undefined || manifest.backend !== undefined,
    "Expected at least one desktop or backend entry",
  );
export type DesktopExtensionManifest = z.infer<typeof desktopExtensionManifestSchema>;

export type DesktopExtensionManifestResult =
  | { state: "valid"; manifest: DesktopExtensionManifest }
  | { state: "invalid"; error: string }
  | { state: "incompatible"; error: string };

export function parseDesktopExtensionManifest(value: unknown): DesktopExtensionManifestResult {
  const header = manifestHeader.safeParse(value);
  if (!header.success) return { state: "invalid", error: z.prettifyError(header.error) };
  if (header.data.desktopApi > DESKTOP_EXTENSION_API_VERSION) {
    return {
      state: "incompatible",
      error: `Desktop API ${header.data.desktopApi} requires a newer codexhost`,
    };
  }
  const manifest = desktopExtensionManifestSchema.safeParse(value);
  return manifest.success
    ? { state: "valid", manifest: manifest.data }
    : { state: "invalid", error: z.prettifyError(manifest.error) };
}

const reservedName = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/iu;
export const HOST_EXTENSION_PAGE_API_VERSION = 1;
export const hostExtensionIdSchema = desktopExtensionIdSchema.refine(
  (id) => !reservedName.test(id),
  "Reserved extension ID",
);

export const hostExtensionResourcePathSchema = pluginRelativeResourceSchema
  .refine(
    (resource) =>
      !/[\x00-\x1f\x7f<>"|*]/u.test(resource) &&
      resource.split("/").every((part) => !/[. ]$/u.test(part) && !reservedName.test(part)),
    "Expected a portable relative resource path",
  )
  .refine(
    (path) => path.split("/").length <= 32,
    "Extension resources may be at most 32 segments deep",
  );

const legacy = desktopExtensionManifestSchema.shape;
const localized = (max: number, min = 0) =>
  z.strictObject({
    en: z.string().trim().min(min).max(max),
    "zh-CN": z.string().trim().min(min).max(max),
  });
const resourceWithSuffix = (suffix: string) =>
  hostExtensionResourcePathSchema.refine(
    (path) => path.endsWith(suffix),
    `Expected a ${suffix} file`,
  );
const moduleEntry = resourceWithSuffix(".mjs");
const style = resourceWithSuffix(".css").optional();
export const hostExtensionCanonicalPath = (path: string) => path.normalize("NFC").toLowerCase();

export const hostExtensionManifestV2Schema = z
  .strictObject({
    manifestVersion: z.literal(2),
    id: hostExtensionIdSchema,
    name: localized(128, 1),
    version: z.string().trim().min(1).max(128),
    description: localized(4096),
    details: localized(16384).optional(),
    author: legacy.author,
    repository: legacy.repository,
    icon: legacy.icon.refine(
      (path) => path === undefined || hostExtensionResourcePathSchema.safeParse(path).success,
    ),
    screenshots: legacy.screenshots.refine(
      (paths) =>
        paths === undefined ||
        paths.every((path) => hostExtensionResourcePathSchema.safeParse(path).success),
    ),
    categories: legacy.categories,
    settingsSchema: legacy.settingsSchema,
    slots: legacy.slots.removeDefault().optional(),
    page: z
      .strictObject({
        apiVersion: z.literal(HOST_EXTENSION_PAGE_API_VERSION),
        entry: moduleEntry,
        style,
        title: localized(128, 1).optional(),
      })
      .optional(),
    widget: z
      .strictObject({
        apiVersion: z.literal(HOST_EXTENSION_PAGE_API_VERSION),
        entry: moduleEntry,
        style,
      })
      .optional(),
    desktop: z
      .strictObject({ apiVersion: z.literal(1), script: resourceWithSuffix(".js"), style })
      .optional(),
    web: z
      .strictObject({ apiVersion: z.literal(1), entry: moduleEntry.optional(), style })
      .refine(
        ({ entry, style }) => entry !== undefined || style !== undefined,
        "Expected a Web entry or style",
      )
      .optional(),
    backend: z.strictObject({ apiVersion: z.literal(1), entry: moduleEntry }).optional(),
  })
  .refine(
    ({ page, widget, desktop, web, backend }) =>
      Boolean(page || widget || desktop || web || backend),
    "Expected at least one page, widget, desktop, web, or backend entry",
  )
  .refine(
    ({ page, widget, web, backend }) =>
      !backend ||
      [page?.entry, widget?.entry, web?.entry].every(
        (entry) =>
          entry === undefined ||
          hostExtensionCanonicalPath(entry) !== hostExtensionCanonicalPath(backend.entry),
      ),
    { path: ["backend", "entry"], message: "A backend entry cannot also be a frontend entry" },
  );

export type HostExtensionManifestV2 = z.infer<typeof hostExtensionManifestV2Schema>;
/** Both on-disk versions are exposed to consumers in canonical v2 form. */
export type HostExtensionManifest = HostExtensionManifestV2;
export type HostExtensionLocalizedText = HostExtensionManifest["name"];

export type HostExtensionManifestResult =
  | { state: "valid"; manifest: HostExtensionManifest }
  | { state: "invalid" | "incompatible"; error: string };

function normalizeText(
  value: string | { en: string; "zh-CN"?: string | undefined },
): HostExtensionLocalizedText {
  return typeof value === "string"
    ? { en: value, "zh-CN": value }
    : { en: value.en, "zh-CN": value["zh-CN"] ?? value.en };
}

export function parseHostExtensionManifest(value: unknown): HostExtensionManifestResult {
  const header = z.object({ manifestVersion: z.int().positive() }).safeParse(value);
  if (!header.success) return { state: "invalid", error: z.prettifyError(header.error) };
  if (header.data.manifestVersion > 2)
    return {
      state: "incompatible",
      error: `Manifest version ${header.data.manifestVersion} requires a newer codexhost`,
    };
  if (header.data.manifestVersion === 1) {
    const legacy = parseDesktopExtensionManifest(value);
    if (legacy.state !== "valid") return legacy;
    const { desktopApi, name, description, details, desktop, backend, ...metadata } =
      legacy.manifest;
    value = {
      ...metadata,
      manifestVersion: 2,
      name: normalizeText(name),
      description: normalizeText(description ?? ""),
      ...(details ? { details: normalizeText(details) } : {}),
      ...(desktop ? { desktop: { apiVersion: desktopApi, ...desktop } } : {}),
      ...(backend ? { backend: { apiVersion: 1, entry: backend.script } } : {}),
    };
  }
  const manifest = hostExtensionManifestV2Schema.safeParse(value);
  return manifest.success
    ? { state: "valid", manifest: manifest.data }
    : { state: "invalid", error: z.prettifyError(manifest.error) };
}
