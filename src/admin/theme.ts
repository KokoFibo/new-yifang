// Tema PrimeVue (Aura) dengan warna utama merah merek Yifang.
import Aura from "@primeuix/themes/aura";
import { definePreset } from "@primeuix/themes";

export const preset = definePreset(Aura, {
  semantic: {
    primary: {
      50: "#fdf3f3",
      100: "#fbe5e4",
      200: "#f8cfcd",
      300: "#f2aba8",
      400: "#e87a76",
      500: "#d9504b",
      600: "#c62a27",
      700: "#a82220",
      800: "#8c201e",
      900: "#741f1d",
      950: "#400c0b",
    },
    colorScheme: {
      light: {
        primary: {
          color: "{primary.600}",
          contrastColor: "#ffffff",
          hoverColor: "{primary.700}",
          activeColor: "{primary.800}",
        },
        highlight: {
          background: "{primary.50}",
          focusBackground: "{primary.100}",
          color: "{primary.700}",
          focusColor: "{primary.800}",
        },
      },
    },
  },
});
