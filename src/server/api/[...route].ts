import { defineEventHandler } from 'h3'
import { dispatch } from '../lib/http.mjs'

export default defineEventHandler(dispatch)
