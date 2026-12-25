import { z } from 'zod'

export const subscribeInput = z.object({ email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()) })
export const apiErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string(), requestId: z.string() }) })
export type ApiErrorBody = z.infer<typeof apiErrorSchema>
export const healthResponse = z.object({ ok: z.literal(true) })

export const sellerTermsVersion = 'seller-preview-v1'
export const sellerRegistration = z.object({
  name: z.string().trim().min(1, 'Enter your full name.').max(100),
  email: subscribeInput.shape.email,
  password: z.string().min(8, 'Use at least 8 characters.').max(128),
  confirm: z.string(),
  accepted: z.literal(true, { error: 'Accept the seller terms and privacy notice to continue.' }),
}).refine(data => data.password === data.confirm, { message: 'Passwords do not match.' })

export const sellerSession = z.strictObject({
  sessionId: z.string().uuid(),
  terms: z.literal(sellerTermsVersion).optional(),
})
export const sellerResult = z.object({ registered: z.boolean() })
export const authConfig = z.object({ url: z.string().url() })
