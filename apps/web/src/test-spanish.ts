// Exercise the real Spanish package before modules build translated labels.
import spanish from "../../../catalog/languages/v1/es.json";
import { setLanguage } from "./i18n";
setLanguage("es", spanish);
