import { z } from 'zod'

export const roles = ['supplier', 'manager', 'procurement', 'admin']
export const id = z.string().regex(/^\d{1,18}$/)
export const currency = z.string().regex(/^[A-Z]{3}$/)
export const date = z.iso.date().refine(value => value >= '2000-01-01' && value <= '2099-12-31', 'Use a date between 2000 and 2099.')
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email())
const reason = z.string().trim().min(5, 'Enter a reason of at least five characters.').max(1000)
const password = z.string().min(12, 'Use at least 12 characters.').refine(value => Buffer.byteLength(value) <= 72, 'Use at most 72 bytes.')
const price = z.string().trim().regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,6})?$/, 'Enter a positive price with up to six decimal places.')
  .refine(value => /[1-9]/.test(value), 'Enter a price greater than zero.')
  .transform(value => value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value)

export const login = z.strictObject({ email, password: z.string().min(1).refine(value => Buffer.byteLength(value) <= 72) })
export const account = z.strictObject({
  email, password, name: z.string().trim().min(2).max(80), role: z.enum(roles), supplier: id.optional(),
}).refine(value => (value.role === 'supplier') === Boolean(value.supplier), 'Select a supplier for a supplier account.')
export const quote = z.strictObject({ item: id, price, currency, per: z.union([z.literal(1), z.literal(100), z.literal(1000)]), effective: date, reason })
export const review = z.strictObject({ id: z.number().int().positive(), status: z.enum(['approved', 'rejected']), reason })
export const disable = z.strictObject({ id: z.number().int().positive() })
export const product = z.strictObject({ product: id, asOf: date.optional() })
