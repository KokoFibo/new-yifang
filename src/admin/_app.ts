// Titik masuk konfigurasi Vue (dipanggil @astrojs/vue untuk setiap pulau Vue): PrimeVue, router, Pinia.
import type { App } from "vue";
import { createPinia } from "pinia";
import PrimeVue from "primevue/config";
import ToastService from "primevue/toastservice";
import ConfirmationService from "primevue/confirmationservice";
import Tooltip from "primevue/tooltip";
import Button from "primevue/button";
import InputText from "primevue/inputtext";
import Textarea from "primevue/textarea";
import Select from "primevue/select";
import MultiSelect from "primevue/multiselect";
import Password from "primevue/password";
import Checkbox from "primevue/checkbox";
import ToggleSwitch from "primevue/toggleswitch";
import DataTable from "primevue/datatable";
import Column from "primevue/column";
import Tag from "primevue/tag";
import Dialog from "primevue/dialog";
import Popover from "primevue/popover";
import Avatar from "primevue/avatar";
import IconField from "primevue/iconfield";
import InputIcon from "primevue/inputicon";
import SelectButton from "primevue/selectbutton";
import Menu from "primevue/menu";
import Skeleton from "primevue/skeleton";
import Message from "primevue/message";
import ProgressBar from "primevue/progressbar";
import Tabs from "primevue/tabs";
import TabList from "primevue/tablist";
import Tab from "primevue/tab";
import TabPanels from "primevue/tabpanels";
import TabPanel from "primevue/tabpanel";
import router from "./router";
import { preset } from "./theme";

const components = {
  Button, InputText, Textarea, Select, MultiSelect, Password, Checkbox, ToggleSwitch, DataTable, Column, Tag, Dialog,
  Popover, Avatar, IconField, InputIcon, SelectButton, Menu, Skeleton, Message, ProgressBar, Tabs, TabList, Tab, TabPanels, TabPanel,
};

export default (app: App) => {
  app.use(createPinia());
  app.use(router);
  app.use(PrimeVue, {
    ripple: false,
    theme: {
      preset,
      options: { darkModeSelector: ".app-dark", cssLayer: { name: "primevue", order: "theme, base, primevue" } },
    },
    locale: {
      emptyMessage: "Tidak ada data",
      emptyFilterMessage: "Tidak ada hasil",
      accept: "Ya",
      reject: "Batal",
      close: "Tutup",
      clear: "Hapus",
      apply: "Terapkan",
    },
  });
  app.use(ToastService);
  app.use(ConfirmationService);
  app.directive("tooltip", Tooltip);
  for (const [name, c] of Object.entries(components)) app.component(name, c);
};
