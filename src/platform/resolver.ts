/**
 * The one place `@forge/resolver` is imported (the lint rule keeps `@forge/*` inside
 * src/platform). Each resolver file hands over a map of handlers keyed by api method name;
 * the user's accountId comes from the invocation context, never from the payload.
 */
import Resolver from '@forge/resolver';
import { registerKitResolvers } from './kit';

export type ResolverDefinitions = ReturnType<Resolver['getDefinitions']>;

/** A handler gets the UI's payload and the caller's accountId ('' when Forge sends none). */
export type ResolverHandler = (payload: unknown, ctx: { accountId: string }) => Promise<unknown>;

/** Defines one Forge resolver function per key, adds the kit's own keys (C14), and returns the definitions. */
export function buildResolver(handlers: Record<string, ResolverHandler>): ResolverDefinitions {
  const resolver = new Resolver();
  for (const [key, handler] of Object.entries(handlers)) {
    resolver.define(key, (req) => handler(req.payload, { accountId: String(req.context?.accountId ?? '') }));
  }
  registerKitResolvers(resolver);
  return resolver.getDefinitions();
}
