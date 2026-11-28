import { beforeEach } from "vitest";

// The Web adapter persists verified catalogs. Each test starts like a fresh browser profile.
beforeEach(() => localStorage.clear());
