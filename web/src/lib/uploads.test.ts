import { describe, expect, it } from "vitest";
import { isUpload, thumbUrl, uploadUrl } from "./uploads";

describe("uploads", () => {
  it("donne la vignette d'une image envoyée, et laisse une image externe", () => {
    const url = uploadUrl("a.jpg");
    expect(url).toBe("/api/v1/uploads/a.jpg");
    expect(isUpload(url)).toBe(true);
    expect(thumbUrl(url)).toBe("/api/v1/uploads/a.jpg?w=240");
    expect(isUpload("https://exemple.org/a.jpg")).toBe(false);
    expect(thumbUrl("https://exemple.org/a.jpg")).toBe(
      "https://exemple.org/a.jpg",
    );
    expect(thumbUrl("")).toBe("");
  });
});
