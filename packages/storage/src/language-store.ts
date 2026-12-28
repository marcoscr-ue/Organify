import Dexie, { type Table } from "dexie";

export interface LanguageInfo {
  code: string;
  name: string;
  revision: number;
  bytes: number;
  sha256: string;
}

export interface LanguageFile extends LanguageInfo {
  contents: string;
}

// Device-wide data, outside account databases and their sync logs.
class LanguageStore extends Dexie {
  files!: Table<LanguageFile, string>;
  preferences!: Table<string, string>;
  constructor() {
    super("organify-languages");
    this.version(1).stores({ files: "code", preferences: "" });
  }
  selected() {
    return this.preferences.get("selected");
  }
  async activate(code: string, file?: LanguageFile) {
    return this.transaction("rw", this.files, this.preferences, async () => {
      if (file) await this.files.put(file);
      if (code !== "en" && !(await this.files.get(code)))
        throw new Error("Missing language");
      await this.preferences.put(code, "selected");
    });
  }
  async remove(code: string) {
    return this.transaction("rw", this.files, this.preferences, async () => {
      if (code === "en") throw new Error("Built-in language");
      const active = (await this.selected()) === code;
      if (active) await this.preferences.put("en", "selected");
      await this.files.delete(code);
      return active;
    });
  }
}
export const languageStore = new LanguageStore();
