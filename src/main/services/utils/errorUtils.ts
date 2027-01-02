
/**
 * Error Handling Utilities
 *
 * Type-safe error handling helpers for use across services and providers.
 */

/**
 * Get a consistent error message from any error type
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  return String(error)
}
