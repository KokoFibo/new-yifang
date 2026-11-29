/// <reference path="../.astro/types.d.ts" />

declare namespace App {
  interface Locals {
    user?: import("./server/permissions").SessionUser;
  }
}
