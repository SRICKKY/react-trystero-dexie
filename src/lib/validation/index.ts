import { z } from "zod";
import { isAllowedLink } from "../../features/links/linkUtils";
import {
  ELEMENT_TYPES,
  EMBED_URL_MAX,
  FONT_FAMILIES,
  MERMAID_SOURCE_MAX,
  SVG_ELEMENT_MAX,
  ICON_ID_MAX,
  ICON_PACK_MAX,
  type SketchElement,
} from "../../types/element";
import {
  BOARD_JSON_VERSION,
  type BoardDocument,
  type PresentationConfig,
} from "../../types/board";

const pointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

const bindingSchema = z
  .object({
    elementId: z.string().min(1),
    focus: z.number().finite(),
    side: z.enum(["n", "s", "e", "w", "center"]).optional(),
  })
  .nullable();

const baseSchema = z.object({
  id: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite(),
  height: z.number().finite(),
  rotation: z.number().finite(),
  strokeColor: z.string(),
  backgroundColor: z.string(),
  strokeWidth: z.number().finite(),
  opacity: z.number().min(0).max(1),
  fillStyle: z.enum(["solid", "hachure", "cross-hatch", "none"]),
  strokeStyle: z.enum(["solid", "dashed", "dotted"]),
  roundness: z.enum(["sharp", "round", "soft"]).optional(),
  roughness: z.number().finite(),
  seed: z.number().finite(),
  groupId: z.string().nullable(),
  frameId: z.string().min(1).nullable().optional(),
  zIndex: z.number().finite(),
  locked: z.boolean(),
  link: z
    .string()
    .refine(isAllowedLink, "Links must be web addresses or element links.")
    .nullable()
    .optional(),
});

const elementSchema: z.ZodType<SketchElement> = z.discriminatedUnion("type", [
  baseSchema.extend({
    type: z.literal("rectangle"),
    fillParentId: z.string().min(1).optional(),
    fillClip: z
      .object({
        x: z.number().finite(),
        y: z.number().finite(),
        width: z.number().finite(),
        height: z.number().finite(),
        roundness: z.enum(["sharp", "round", "soft"]).optional(),
      })
      .optional(),
  }),
  baseSchema.extend({
    type: z.literal("ellipse"),
    startAngle: z.number().finite().optional(),
    sweepAngle: z.number().finite().min(1).max(360).optional(),
  }),
  baseSchema.extend({ type: z.literal("diamond") }),
  baseSchema.extend({
    type: z.literal("line"),
    points: z.array(pointSchema).min(2),
    startBinding: bindingSchema.optional(),
    endBinding: bindingSchema.optional(),
  }),
  baseSchema.extend({
    type: z.literal("arrow"),
    points: z.array(pointSchema).min(2),
    startArrowhead: z.enum(["none", "arrow", "triangle", "dot"]),
    endArrowhead: z.enum(["none", "arrow", "triangle", "dot"]),
    arrowType: z.enum(["sharp", "round", "elbow"]).optional(),
    startBinding: bindingSchema,
    endBinding: bindingSchema,
    routing: z.enum(["straight", "elbow"]).optional(),
    manualRoute: z.boolean().optional(),
  }),
  baseSchema.extend({
    type: z.literal("freehand"),
    points: z.array(pointSchema).min(1),
    pressures: z.array(z.number().finite().min(0).max(1)).optional(),
    fillParentId: z.string().min(1).optional(),
    fillClip: z
      .object({
        x: z.number().finite(),
        y: z.number().finite(),
        width: z.number().finite(),
        height: z.number().finite(),
        roundness: z.enum(["sharp", "round", "soft"]).optional(),
      })
      .optional(),
  }),
  baseSchema.extend({
    type: z.literal("text"),
    text: z.string(),
    fontSize: z.number().positive(),
    fontFamily: z.enum(FONT_FAMILIES),
    fontWeight: z.enum(["normal", "bold"]),
    fontStyle: z.enum(["normal", "italic"]),
    textAlign: z.enum(["left", "center", "right"]),
    verticalAlign: z.enum(["top", "middle", "bottom"]).optional(),
    containerId: z.string().min(1).nullable().optional(),
    autoResize: z.boolean().optional(),
    textOffsetY: z.number().finite().nonnegative().optional(),
  }),
  baseSchema.extend({
    type: z.literal("image"),
    assetId: z.string().min(1),
    mimeType: z.string().min(1),
    naturalWidth: z.number().positive(),
    naturalHeight: z.number().positive(),
  }),
  baseSchema.extend({
    type: z.literal("note"),
    text: z.string(),
    fontSize: z.number().positive(),
    fontFamily: z.enum(FONT_FAMILIES),
    fontWeight: z.enum(["normal", "bold"]),
    fontStyle: z.enum(["normal", "italic"]),
    textAlign: z.enum(["left", "center", "right"]),
    createdAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  }),
  baseSchema.extend({
    type: z.literal("frame"),
    name: z.string().min(1).max(80),
  }),
  baseSchema.extend({
    type: z.literal("embed"),
    url: z.string().max(EMBED_URL_MAX),
  }),
  baseSchema.extend({
    type: z.literal("svg"),
    svg: z.string().min(1).max(SVG_ELEMENT_MAX),
    mermaidSource: z.string().max(MERMAID_SOURCE_MAX).optional(),
    mermaidTheme: z
      .enum(["default", "neutral", "dark", "forest", "base"])
      .optional(),
    icon: z
      .object({
        id: z.string().min(1).max(ICON_ID_MAX),
        pack: z.string().min(1).max(ICON_PACK_MAX),
        color: z.enum(["official", "stroke"]),
      })
      .optional(),
  }),
]);

export const presentationConfigSchema: z.ZodType<PresentationConfig> = z.object(
  {
    frames: z
      .array(
        z.object({
          id: z.string().min(1).max(100),
          name: z.string().trim().min(1).max(80),
          order: z.number().int().min(0).max(100_000),
          x: z.number().finite(),
          y: z.number().finite(),
          width: z.number().finite().positive().max(1_000_000),
          height: z.number().finite().positive().max(1_000_000),
          background: z.string().max(64).optional(),
          transition: z.enum(["none", "fade", "slide"]).optional(),
          durationSeconds: z.number().int().min(1).max(86_400).optional(),
          speakerNotes: z.string().max(10_000).optional(),
          elementId: z.string().min(1).max(100).optional(),
          animations: z
            .array(
              z.object({
                id: z.string().min(1).max(100),
                elementIds: z.array(z.string().min(1).max(100)).min(1).max(500),
                effect: z.enum([
                  "fade-in",
                  "slide-up",
                  "slide-down",
                  "slide-left",
                  "slide-right",
                ]),
              }),
            )
            .max(200)
            .optional(),
        }),
      )
      .max(100),
    autoPlay: z.boolean().optional(),
    flow: z
      .object({
        animation: z
          .enum([
            "smooth-pan-zoom",
            "smart-animate",
            "linear-slide",
            "dissolve",
          ])
          .optional(),
        easing: z
          .enum(["ease-in-out", "ease-in", "ease-out", "linear", "custom"])
          .optional(),
        easingCurve: z
          .object({
            x1: z.number().finite().min(0).max(1),
            y1: z.number().finite().min(0).max(1),
            x2: z.number().finite().min(0).max(1),
            y2: z.number().finite().min(0).max(1),
          })
          .optional(),
        transitionDurationSeconds: z
          .number()
          .finite()
          .min(0.05)
          .max(5)
          .optional(),
        delaySeconds: z.number().finite().min(0).max(3).optional(),
        framingStrategy: z
          .enum(["dynamic-zoom", "fit-bounds", "center-frame"])
          .optional(),
        parallaxDepth: z.boolean().optional(),
        motionBlur: z.boolean().optional(),
        motionBlurIntensity: z.enum(["low", "medium", "high"]).optional(),
        navigationMode: z.enum(["click-keys", "timed-auto"]).optional(),
        navigationIntervalSeconds: z
          .number()
          .finite()
          .min(1)
          .max(300)
          .optional(),
      })
      .superRefine((flow, context) => {
        if (flow.easing === "custom" && !flow.easingCurve) {
          context.addIssue({
            code: "custom",
            message: "A custom easing curve is required for custom easing.",
            path: ["easingCurve"],
          });
        }
      })
      .optional(),
  },
);

export const boardDocumentSchema: z.ZodType<BoardDocument> = z.object({
  version: z.number().int().positive(),
  name: z.string().optional(),
  elements: z.array(elementSchema),
  presentation: presentationConfigSchema.optional(),
});

export const boardPresentationSchema = presentationConfigSchema;

export const elementBatchSchema = z.object({
  upserts: z.array(elementSchema),
  deletedIds: z.array(z.string()),
});

export function parseBoardDocument(input: unknown): BoardDocument {
  const parsed = boardDocumentSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error("Invalid SketchFlow JSON");
  }
  if (parsed.data.version > BOARD_JSON_VERSION) {
    throw new Error("Unsupported board file version");
  }
  for (const el of parsed.data.elements) {
    if (!ELEMENT_TYPES.includes(el.type)) {
      throw new Error(`Unsupported element type: ${el.type}`);
    }
  }
  return parsed.data;
}

export const PASSWORD_MIN_LENGTH = 8;
const SPECIAL_CHAR = /[^A-Za-z0-9]/;

export function passwordRequirements(password: string) {
  return {
    minLength: password.length >= PASSWORD_MIN_LENGTH,
    specialChar: SPECIAL_CHAR.test(password),
  };
}

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, "Password must be at least 8 characters")
  .regex(SPECIAL_CHAR, "Password must include a special character");

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

export const profileNameSchema = z
  .string()
  .trim()
  .min(1, "Name is required")
  .max(80, "Name is too long");

export const AVATAR_MAX_BYTES = 10 * 1024 * 1024;
export const AVATAR_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export function avatarFileError(file: {
  type: string;
  size: number;
}): string | null {
  if (file.size < 1) return "Choose an image";
  if (!AVATAR_MIME_TYPES.has(file.type)) {
    return "Use a PNG, JPEG, WebP, or GIF image";
  }
  if (file.size > AVATAR_MAX_BYTES) return "Image must be 10 MB or smaller";
  return null;
}

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: passwordSchema,
});

export const setPasswordSchema = z.object({
  newPassword: passwordSchema,
});

export const boardNameSchema = z
  .string()
  .trim()
  .min(1, "Board name is required")
  .max(80);

export const shareSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(["EDITOR", "VIEWER"]),
});

export const workspaceNameSchema = z
  .string()
  .trim()
  .min(2, "Team name is too short")
  .max(40, "Team name is too long");

export const workspaceInviteSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(["ADMIN", "MEMBER"]),
});

export const templateNameSchema = z
  .string()
  .trim()
  .min(1, "Template name is required")
  .max(80);

export const templateDescriptionSchema = z
  .string()
  .trim()
  .max(200, "Description is too long")
  .optional();

export const versionLabelSchema = z
  .string()
  .trim()
  .max(80, "Version name is too long")
  .optional();

export const commentBodySchema = z
  .string()
  .trim()
  .min(1, "Comment cannot be empty")
  .max(2000, "Comment is too long");

export const commentCreateSchema = z.object({
  body: commentBodySchema,
  x: z.number().finite(),
  y: z.number().finite(),
  parentId: z.string().cuid().optional(),
});

export const commentReactionSchema = z.object({
  emoji: z.enum([
    "👍",
    "👀",
    "😊",
    "❤️",
    "🎉",
    "🙏",
    "✅",
    "🔥",
    "🚀",
    "👏",
    "😕",
  ]),
});
