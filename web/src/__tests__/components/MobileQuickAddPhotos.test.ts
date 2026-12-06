import { describe, expect, it, vi } from "vitest"
import { nextTick } from "vue"
import { flushPromises, mount } from "@vue/test-utils"
import MobileQuickAdd from "@/components/mobile/MobileQuickAdd.vue"
import { useSettings, type PhotoEntry } from "@/composables/useSettings"

const AiImportPanelStub = {
  name: "AiImportPanel",
  emits: ["done", "manual"],
  template: `<div><button class="ai-stub" @click="$emit('done', 1)">AI stub</button></div>`,
}

interface PhotoFetchState {
  list: PhotoEntry[]
  failUploadNames?: string[]
  failPatch?: boolean
  failDelete?: boolean
}

function seedPhoto(id: string, selected: boolean): PhotoEntry {
  return { id, url: `/uploads/photos/${id}.jpg`, selected, created_at: "2026-01-01T00:00:00Z" }
}

function installPhotoFetch(state: PhotoFetchState) {
  let uploadCounter = 0
  vi.mocked(fetch).mockImplementation(async (url, options) => {
    const path = String(url)
    const method = (options?.method as string) || "GET"
    if (path.includes("/api/v1/photos/") && method === "PATCH") {
      if (state.failPatch) {
        return new Response(JSON.stringify({ detail: "Patch failed" }), { status: 500 })
      }
      const body = JSON.parse(String(options?.body ?? "{}")) as { selected: boolean }
      const id = path.split("/photos/")[1]!
      return new Response(JSON.stringify({
        id,
        url: `/uploads/photos/${id}-patched.jpg`,
        selected: body.selected,
        created_at: "2026-01-02T00:00:00Z",
      }), { status: 200 })
    }
    if (path.includes("/api/v1/photos/") && method === "DELETE") {
      if (state.failDelete) {
        return new Response(JSON.stringify({ detail: "Delete failed" }), { status: 500 })
      }
      return new Response(null, { status: 204 })
    }
    if (path.includes("/api/v1/photos") && method === "POST") {
      const file = (options?.body as FormData | undefined)?.get("file") as File | null
      if (file && state.failUploadNames?.includes(file.name)) {
        return new Response(JSON.stringify({ detail: "Too large" }), { status: 413 })
      }
      uploadCounter += 1
      return new Response(JSON.stringify({
        id: `uploaded-${uploadCounter}`,
        url: `/uploads/photos/${file?.name ?? "photo.jpg"}`,
        selected: true,
        created_at: "2026-01-03T00:00:00Z",
      }), { status: 201 })
    }
    if (path.includes("/api/v1/photos") && method === "GET") {
      return new Response(JSON.stringify(state.list), { status: 200 })
    }
    return new Response(JSON.stringify(method === "GET" ? [] : {}), { status: 200 })
  })
}

function photoCalls(method: string) {
  return vi.mocked(fetch).mock.calls.filter(([url, options]) =>
    String(url).includes("/api/v1/photos") && ((options as RequestInit | undefined)?.method || "GET") === method)
}

async function mountPhotosTab(state: PhotoFetchState, seed: PhotoEntry[]) {
  installPhotoFetch(state)
  useSettings().photos.value = seed
  const wrapper = mount(MobileQuickAdd, {
    global: { stubs: { AiImportPanel: AiImportPanelStub } },
  })
  await flushPromises()
  await wrapper.findAll(".mqa-tab").find(tab => tab.text() === "Photos")!.trigger("click")
  await flushPromises()
  await nextTick()
  return wrapper
}

async function selectFiles(wrapper: ReturnType<typeof mount>, files: File[]) {
  const input = wrapper.find(".mqa-photo-input")
  Object.defineProperty(input.element, "files", { value: files, configurable: true })
  await input.trigger("change")
  await flushPromises()
  await nextTick()
  return input
}

describe("MobileQuickAdd Photos tab", () => {
  it("is the fourth tab and switches to the photo panel without a footer", async () => {
    const wrapper = await mountPhotosTab({ list: [] }, [])

    expect(wrapper.findAll(".mqa-tab").map(tab => tab.text())).toEqual(["Smart", "Event", "Task", "Photos"])
    expect(wrapper.find(".mqa-tab.active").text()).toBe("Photos")
    expect(wrapper.findAll(".mqa-tab").find(tab => tab.text() === "Photos")!.attributes("aria-pressed")).toBe("true")
    expect(wrapper.find(".mqa-sheet").attributes("aria-label")).toContain("photos")
    expect(wrapper.find(".mqa-photo-upload").exists()).toBe(true)
    expect(wrapper.find(".mqa-photo-input").attributes("accept")).toBe("image/*")
    expect(wrapper.find(".ai-stub").exists()).toBe(false)
    expect(wrapper.find(".mqa-footer").exists()).toBe(false)
  })

  it("shows the empty state when there are no photos", async () => {
    const wrapper = await mountPhotosTab({ list: [] }, [])

    expect(wrapper.find(".mqa-photo-empty").text()).toBe("No photos yet")
    expect(wrapper.find(".mqa-photo-grid").exists()).toBe(false)
    expect(wrapper.find(".mqa-photo-upload").exists()).toBe(true)
    expect(useSettings().photos.value).toEqual([])
  })

  it("renders selected and unselected photos with check, pressed state and image src", async () => {
    const seed = [seedPhoto("p1", true), seedPhoto("p2", false)]
    const wrapper = await mountPhotosTab({ list: seed }, seed)

    const toggles = wrapper.findAll(".mqa-photo-toggle")
    expect(toggles).toHaveLength(2)
    expect(toggles[0]!.attributes("aria-pressed")).toBe("true")
    expect(toggles[0]!.attributes("aria-label")).toBe("Disable photo")
    expect(toggles[0]!.find("img").attributes("src")).toBe("/uploads/photos/p1.jpg")
    expect(toggles[0]!.find(".mqa-photo-check").exists()).toBe(true)
    expect(toggles[1]!.attributes("aria-pressed")).toBe("false")
    expect(toggles[1]!.attributes("aria-label")).toBe("Enable photo")
    expect(toggles[1]!.find("img").attributes("src")).toBe("/uploads/photos/p2.jpg")
    expect(toggles[1]!.find(".mqa-photo-check").exists()).toBe(false)

    const items = wrapper.findAll(".mqa-photo-item")
    expect(items[0]!.classes()).toContain("selected")
    expect(items[1]!.classes()).not.toContain("selected")
  })

  it("refreshes the photo list from the server when entering the tab", async () => {
    const server = [seedPhoto("server", true)]
    const wrapper = await mountPhotosTab({ list: server }, [seedPhoto("local", false)])

    expect(photoCalls("GET").length).toBeGreaterThan(0)
    expect(useSettings().photos.value.map(photo => photo.id)).toEqual(["server"])
    expect(wrapper.find(".mqa-photo-toggle img").attributes("src")).toBe("/uploads/photos/server.jpg")
  })

  it("opens the file picker from the upload button", async () => {
    const wrapper = await mountPhotosTab({ list: [] }, [])
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {})
    try {
      await wrapper.find(".mqa-photo-upload").trigger("click")
      expect(click).toHaveBeenCalled()
    } finally {
      click.mockRestore()
    }
  })

  it("uploads multiple files, appends them and resets the input", async () => {
    const wrapper = await mountPhotosTab({ list: [] }, [])
    const first = new File(["a"], "a.jpg", { type: "image/jpeg" })
    const second = new File(["b"], "b.jpg", { type: "image/jpeg" })

    const input = await selectFiles(wrapper, [first, second])

    expect(photoCalls("POST")).toHaveLength(2)
    expect(photoCalls("POST")[0]![1]?.body).toBeInstanceOf(FormData)
    expect(useSettings().photos.value.map(photo => photo.id)).toEqual(["uploaded-1", "uploaded-2"])
    expect(useSettings().photos.value.map(photo => photo.url)).toEqual([
      "/uploads/photos/a.jpg",
      "/uploads/photos/b.jpg",
    ])
    expect((input.element as HTMLInputElement).value).toBe("")
    expect(wrapper.find(".mqa-photo-error").exists()).toBe(false)
    expect(wrapper.findAll(".mqa-photo-item")).toHaveLength(2)
  })

  it("keeps successes and shows an alert when one upload fails", async () => {
    const wrapper = await mountPhotosTab({ list: [], failUploadNames: ["bad.jpg"] }, [])
    await selectFiles(wrapper, [
      new File(["a"], "good.jpg", { type: "image/jpeg" }),
      new File(["b"], "bad.jpg", { type: "image/jpeg" }),
    ])

    expect(photoCalls("POST")).toHaveLength(2)
    expect(useSettings().photos.value.map(photo => photo.id)).toEqual(["uploaded-1"])
    const error = wrapper.find(".mqa-photo-error")
    expect(error.attributes("role")).toBe("alert")
    expect(error.text()).toContain("Couldn't upload photo. Try again.")
  })

  it("shows an alert and appends nothing when every upload fails", async () => {
    const wrapper = await mountPhotosTab({ list: [], failUploadNames: ["bad.jpg"] }, [])
    await selectFiles(wrapper, [new File(["b"], "bad.jpg", { type: "image/jpeg" })])

    expect(photoCalls("POST")).toHaveLength(1)
    expect(useSettings().photos.value).toEqual([])
    expect(wrapper.find(".mqa-photo-error").text()).toContain("Couldn't upload photo. Try again.")
    expect(wrapper.find(".mqa-photo-empty").exists()).toBe(true)
  })

  it("does nothing when the file selection is empty", async () => {
    const wrapper = await mountPhotosTab({ list: [] }, [])
    await selectFiles(wrapper, [])

    expect(photoCalls("POST")).toHaveLength(0)
    expect(wrapper.find(".mqa-photo-error").exists()).toBe(false)
  })

  it("toggles photos on and off from the PATCH response", async () => {
    const seed = [seedPhoto("p1", true), seedPhoto("p2", false)]
    const wrapper = await mountPhotosTab({ list: seed }, seed)

    await wrapper.findAll(".mqa-photo-toggle")[0]!.trigger("click")
    await flushPromises()
    await nextTick()
    await wrapper.findAll(".mqa-photo-toggle")[1]!.trigger("click")
    await flushPromises()
    await nextTick()

    const patches = photoCalls("PATCH")
    expect(patches).toHaveLength(2)
    expect(String(patches[0]![0])).toContain("/api/v1/photos/p1")
    expect(JSON.parse(String((patches[0]![1] as RequestInit).body))).toEqual({ selected: false })
    expect(String(patches[1]![0])).toContain("/api/v1/photos/p2")
    expect(JSON.parse(String((patches[1]![1] as RequestInit).body))).toEqual({ selected: true })

    expect(useSettings().photos.value).toEqual([
      { id: "p1", url: "/uploads/photos/p1-patched.jpg", selected: false, created_at: "2026-01-02T00:00:00Z" },
      { id: "p2", url: "/uploads/photos/p2-patched.jpg", selected: true, created_at: "2026-01-02T00:00:00Z" },
    ])
    expect(wrapper.findAll(".mqa-photo-toggle")[0]!.attributes("aria-pressed")).toBe("false")
    expect(wrapper.findAll(".mqa-photo-toggle")[1]!.attributes("aria-pressed")).toBe("true")
  })

  it("leaves a photo unchanged and shows an alert when toggling fails", async () => {
    const seed = [seedPhoto("p1", true)]
    const wrapper = await mountPhotosTab({ list: seed, failPatch: true }, seed)

    await wrapper.find(".mqa-photo-toggle").trigger("click")
    await flushPromises()
    await nextTick()

    expect(photoCalls("PATCH")).toHaveLength(1)
    expect(useSettings().photos.value).toEqual(seed)
    expect(wrapper.find(".mqa-photo-toggle").attributes("aria-pressed")).toBe("true")
    expect(wrapper.find(".mqa-photo-error").text()).toContain("Couldn't update photo. Try again.")
  })

  it("cancels a delete confirmation without calling DELETE", async () => {
    const seed = [seedPhoto("p1", true)]
    const wrapper = await mountPhotosTab({ list: seed }, seed)

    await wrapper.find(".mqa-photo-delete").trigger("click")
    await nextTick()
    expect(wrapper.find(".mqa-photo-confirm").exists()).toBe(true)
    expect(wrapper.find(".mqa-photo-confirm").text()).toContain("Delete photo? This cannot be undone.")

    await wrapper.find(".mqa-photo-confirm-cancel").trigger("click")
    await nextTick()

    expect(photoCalls("DELETE")).toHaveLength(0)
    expect(wrapper.find(".mqa-photo-confirm").exists()).toBe(false)
    expect(useSettings().photos.value).toEqual(seed)
  })

  it("removes a photo after confirming deletion", async () => {
    const seed = [seedPhoto("p1", true)]
    const wrapper = await mountPhotosTab({ list: seed }, seed)

    await wrapper.find(".mqa-photo-delete").trigger("click")
    await nextTick()
    await wrapper.find(".mqa-photo-confirm-delete").trigger("click")
    await flushPromises()
    await nextTick()

    expect(photoCalls("DELETE")).toHaveLength(1)
    expect(String(photoCalls("DELETE")[0]![0])).toContain("/api/v1/photos/p1")
    expect(useSettings().photos.value).toEqual([])
    expect(wrapper.find(".mqa-photo-confirm").exists()).toBe(false)
    expect(wrapper.find(".mqa-photo-empty").exists()).toBe(true)
  })

  it("keeps the photo and shows an alert when deletion fails", async () => {
    const seed = [seedPhoto("p1", true)]
    const wrapper = await mountPhotosTab({ list: seed, failDelete: true }, seed)

    await wrapper.find(".mqa-photo-delete").trigger("click")
    await nextTick()
    await wrapper.find(".mqa-photo-confirm-delete").trigger("click")
    await flushPromises()
    await nextTick()

    expect(photoCalls("DELETE")).toHaveLength(1)
    expect(useSettings().photos.value).toEqual(seed)
    expect(wrapper.find(".mqa-photo-confirm").exists()).toBe(false)
    expect(wrapper.find(".mqa-photo-error").text()).toContain("Couldn't delete photo. Try again.")
  })
})
