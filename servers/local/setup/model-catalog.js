'use strict';
// v0.8.15.173 (placing a model is scripted, with recommended models): a small catalogue of image models from
// their official Hugging Face repositories, each with its license. Nothing is taken without the user's agreement to that
// license (--accept-license / the window's check box), and nothing is guessed: Hugging Face's API gives each file's size
// and SHA-256, which the download is checked against. Beyond the catalogue, --model-url takes any URL (the license is the
// user's own concern then). Plain JavaScript, English console text only.
// v0.8.19.116 (anime image models: three SDXL checkpoints of the Illustrious line and Anima): a file may come from CivitAI
// (`civitai: { modelId, site?, baseModel?, versionId? }`), where those models are published and Hugging Face has none of
// them. CivitAI's API gives the newest version (or the version named), its model file, and the file's SHA-256, which the
// download is checked against; the version taken is said in the log and kept with the model in the image server's settings
// ("source"). civitai.com and civitai.red (the same company, account and key; models with mature content are listed on
// .red) are both asked, the entry's own first. Some files need the user's CivitAI API key: it is read from the environment
// (CIVITAI_API_KEY; Heaven's Door's local servers window keeps it in IC-Source's .env and hands it to the setup) and sent
// only as an Authorization header to CivitAI's own download address, never in a URL; the address CivitAI sends the
// download on to is signed and needs no key. When CivitAI cannot be reached, a file downloaded in the browser can be
// given instead (--catalog-file). `prediction` ("v" for a v-prediction checkpoint) adds stable-diffusion.cpp's
// --prediction; `promptStyle` tells the Character how this model reads a prompt (image-server.js says it with the model).
const fs = require('node:fs');
const path = require('node:path');
const { fetchJson, downloadFile, formatBytes, progressLogger, fileSha256, USER_AGENT } = require('./downloads.js');
const llamaCpp = require('./llama-cpp-release.js'); // T73 (R13): llama.cpp's license, one place

const HF = 'https://huggingface.co';
/** v0.8.19.116: CivitAI's two addresses (one API and one account behind both). */
const CIVITAI_SITES = Object.freeze({ com: 'https://civitai.com', red: 'https://civitai.red' });
const CIVITAI_KEY_ENV = 'CIVITAI_API_KEY';
const CIVITAI_KEY_NEEDED = 'CivitAI needs your CivitAI API key to download this model: create one on CivitAI (your account\'s Settings, API Keys) and enter it in Heaven\'s Door\'s local servers window ("CivitAI API key"; on the command line: the environment variable ' + CIVITAI_KEY_ENV + '). Or download the file in your browser and give it with --catalog-file.';
/** v0.8.19.116: how a model reads the prompt the Character writes (image-edit.ts says it to the Character). */
const PROMPT_STYLES = Object.freeze(['danbooru-tags', 'tags-and-text']);

/**
 * The catalogue. `files`: what to download, in order; `argName` is how stable-diffusion.cpp is given the file ("-m" the main checkpoint,
 * "--vae" a VAE, v0.8.17.6: "--diffusion-model" and "--llm" for a model in parts); `file` may be in a folder of the repository.
 * `saveAs` is the name on disk. The defaults are what the image server uses when a client gives none (v0.8.17.6: `cfgScale`,
 * sent with every picture, when the model needs its own); `serverArgs` (v0.8.17.6) are more arguments for sd-server's start.
 */
/**
 * v0.8.19.9 (a model downloaded every time an image model is added is wasteful): Z-Image Turbo and
 * FLUX.2 [klein] 4B both read the prompt with Qwen3 4B; stable-diffusion.cpp's guides name two files of it (the Instruct 2507 by
 * Unsloth for Z-Image, Qwen's own for klein). `alternatives`: a file that may stand in for this one; when this one is not here and
 * an alternative is (and is whole), that one is used and nothing is downloaded. When neither is here, this one is downloaded.
 */
const QWEN3_4B_INSTRUCT = Object.freeze({ repo: 'unsloth/Qwen3-4B-Instruct-2507-GGUF', file: 'Qwen3-4B-Instruct-2507-Q8_0.gguf', saveAs: 'Qwen3-4B-Instruct-2507-Q8_0.gguf' });
const QWEN3_4B = Object.freeze({ repo: 'Qwen/Qwen3-4B-GGUF', file: 'Qwen3-4B-Q8_0.gguf', saveAs: 'Qwen3-4B-Q8_0.gguf' });
/** T157: Qwen3-VL 4B Instruct (Unsloth's Q8_0): the text encoder of FLUX.3 Image Klein and Krea 2 Turbo, and Krea 2's content filter. */
const QWEN3_VL_4B = Object.freeze({ repo: 'unsloth/Qwen3-VL-4B-Instruct-GGUF', file: 'Qwen3-VL-4B-Instruct-Q8_0.gguf', saveAs: 'Qwen3-VL-4B-Instruct-Q8_0.gguf' });
/** v0.8.19.116: the SDXL VAE that works in fp16 (SDXL 1.0's entry and the anime SDXL checkpoints share the one file). */
const SDXL_VAE_FIX = Object.freeze({ repo: 'madebyollin/sdxl-vae-fp16-fix', file: 'sdxl_vae.safetensors', saveAs: 'sdxl_vae-fp16-fix.safetensors', argName: '--vae' });
const SDXL_VAE_LICENSE = Object.freeze({ name: 'MIT License (madebyollin)', url: HF + '/madebyollin/sdxl-vae-fp16-fix', applies: 'sdxl_vae-fp16-fix.safetensors' });
/** v0.8.19.116: Anima's text encoder (Qwen3 0.6B Base) and VAE (Qwen-Image's), from its official repository; every Anima entry shares them. */
const ANIMA_TEXT_ENCODER = Object.freeze({ repo: 'circlestone-labs/Anima', file: 'split_files/text_encoders/qwen_3_06b_base.safetensors', saveAs: 'qwen_3_06b_base.safetensors', argName: '--llm' });
const ANIMA_VAE = Object.freeze({ repo: 'circlestone-labs/Anima', file: 'split_files/vae/qwen_image_vae.safetensors', saveAs: 'qwen_image_vae.safetensors', argName: '--vae' });
const ANIMA_PARTS_LICENSES = Object.freeze([
    Object.freeze({ name: 'Apache License 2.0 (Qwen3 0.6B Base, Qwen; in the Anima repository)', url: HF + '/Qwen/Qwen3-0.6B-Base', applies: 'qwen_3_06b_base.safetensors' }),
    Object.freeze({ name: 'Apache License 2.0 (the Qwen-Image VAE, Qwen; in the Anima repository)', url: HF + '/Qwen/Qwen-Image', applies: 'qwen_image_vae.safetensors' }),
]);
const ANIMA_LICENSE = 'CircleStone Labs Non-Commercial License (non-commercial use; the pictures it makes may be used commercially; as a derivative of NVIDIA Cosmos-Predict2 also under the NVIDIA Open Model License)';
const FAIPL = 'https://freedevproject.org/faipl-1.0-sd/';
/** v0.8.19.116: the Illustrious line's SDXL checkpoints: Euler a and their own guidance scale. */
const ILLUSTRIOUS_ARGS = (cfg) => Object.freeze(['--cfg-scale', cfg.toFixed(1), '--sampling-method', 'euler_a']);

const CATALOG = Object.freeze([
    // v0.8.17.6 (a model for photographs that fits a GPU of about 16 GB): Z-Image Turbo, as stable-diffusion.cpp's
    // own guide (docs/z_image.md) runs it: the GGUF diffusion model, the Qwen3 4B text encoder (--llm) and the FLUX VAE, cfg-scale 1.0,
    // 8 steps. Every file is Apache 2.0. Q8_0 of both: about 11.2 GB, which fits a 16 GB GPU with room for drawing.
    Object.freeze({
        id: 'z-image-turbo',
        label: 'Z-Image Turbo (photographs; 1024x1024, 8 steps; the recommendation; about 11.2 GB; 12 GB of VRAM or more)',
        recommended: true,
        minVramMiB: 12 * 1024,
        defaults: { size: '1024x1024', steps: 8, cfgScale: 1 },
        // v0.8.19.77 (the largest it draws is the size it is best at): Alibaba Cloud Model Studio, z-image-turbo: total pixels 512x512 to 2048x2048, recommended 1024x1024 to 1536x1536 for better quality
        bestSize: '1536x1536',
        serverArgs: Object.freeze(['--cfg-scale', '1.0', '--diffusion-fa']),
        files: Object.freeze([
            Object.freeze({ repo: 'leejet/Z-Image-Turbo-GGUF', file: 'z_image_turbo-Q8_0.gguf', saveAs: 'z_image_turbo-Q8_0.gguf', argName: '--diffusion-model' }),
            Object.freeze({ ...QWEN3_4B_INSTRUCT, argName: '--llm', alternatives: Object.freeze([QWEN3_4B]) }), // v0.8.19.9
            Object.freeze({ repo: 'Comfy-Org/Z-Image-Turbo', file: 'split_files/vae/ae.safetensors', saveAs: 'z_image_ae.safetensors', argName: '--vae' }),
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: 'Apache License 2.0 (Z-Image Turbo, Tongyi-MAI; GGUF by leejet)', url: HF + '/leejet/Z-Image-Turbo-GGUF', applies: 'z_image_turbo-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (Qwen3 4B Instruct 2507; GGUF by Unsloth)', url: HF + '/unsloth/Qwen3-4B-Instruct-2507-GGUF', applies: 'Qwen3-4B-Instruct-2507-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (the FLUX.1 VAE, as Comfy-Org packs it for Z-Image Turbo)', url: HF + '/Comfy-Org/Z-Image-Turbo', applies: 'z_image_ae.safetensors' }),
        ]),
    }),
    // v0.8.19.56 ("Z-Image-Engineer-V6"): not an image model of its own but a Qwen3 4B fine-tuned by BennyDaBall to
    // read Z-Image Turbo's prompts (its text encoder; Apache 2.0). Z-Image Turbo as above with it as the --llm: the same diffusion
    // model and VAE files (not downloaded again when Z-Image Turbo is here). Its other use, rewriting a prompt before drawing, is
    // not the image server's (the server only encodes the prompt it is given). Its maker's own GGUF repository is gone: the GGUF is
    // mradermacher's (Apache 2.0 too); saveAs is kept: the image server reads the file by that name, so one placed before goes on
    // working; a setup run again compares it with this repository's file and downloads it when it differs.
    Object.freeze({
        id: 'z-image-turbo-engineer-v6',
        label: 'Z-Image Turbo + Z-Image-Engineer-V6 (Z-Image Turbo with a text encoder tuned for it; 1024x1024, 8 steps; about 11.2 GB; 12 GB of VRAM or more)',
        recommended: false,
        minVramMiB: 12 * 1024,
        defaults: { size: '1024x1024', steps: 8, cfgScale: 1 },
        // v0.8.19.77 (the largest it draws is the size it is best at): Z-Image Turbo's own (the same diffusion model)
        bestSize: '1536x1536',
        serverArgs: Object.freeze(['--cfg-scale', '1.0', '--diffusion-fa']),
        files: Object.freeze([
            Object.freeze({ repo: 'leejet/Z-Image-Turbo-GGUF', file: 'z_image_turbo-Q8_0.gguf', saveAs: 'z_image_turbo-Q8_0.gguf', argName: '--diffusion-model' }),
            Object.freeze({ repo: 'mradermacher/Z-Image-Engineer-V6-GGUF', file: 'Z-Image-Engineer-V6.Q8_0.gguf', saveAs: 'Z-Image-Engineer-V6-Q8_0.gguf', argName: '--llm' }),
            Object.freeze({ repo: 'Comfy-Org/Z-Image-Turbo', file: 'split_files/vae/ae.safetensors', saveAs: 'z_image_ae.safetensors', argName: '--vae' }),
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: 'Apache License 2.0 (Z-Image Turbo, Tongyi-MAI; GGUF by leejet)', url: HF + '/leejet/Z-Image-Turbo-GGUF', applies: 'z_image_turbo-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (Z-Image-Engineer V6, BennyDaBall; GGUF by mradermacher)', url: HF + '/mradermacher/Z-Image-Engineer-V6-GGUF', applies: 'Z-Image-Engineer-V6-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (the FLUX.1 VAE, as Comfy-Org packs it for Z-Image Turbo)', url: HF + '/Comfy-Org/Z-Image-Turbo', applies: 'z_image_ae.safetensors' }),
        ]),
    }),
    // v0.8.19.56 (Z-Image, the undistilled model): Tongyi-MAI's Z-Image, the non-distilled model Z-Image Turbo was made from:
    // guidance (cfg-scale 3 to 5, so a negative prompt counts) and 28 to 50 steps (its model card); slower than Turbo, more varied.
    // leejet's GGUF (converted with stable-diffusion.cpp), the same Qwen3 4B text encoder and VAE as Z-Image Turbo. Apache 2.0.
    Object.freeze({
        id: 'z-image',
        label: 'Z-Image (the non-distilled base of Z-Image Turbo; 1024x1024, 30 steps with guidance, slower; about 11.2 GB; 12 GB of VRAM or more)',
        recommended: false,
        minVramMiB: 12 * 1024,
        defaults: { size: '1024x1024', steps: 30, cfgScale: 4 },
        // v0.8.19.77 (the largest it draws is the size it is best at): the Z-Image model card: 512x512 to 2048x2048 total area; as Z-Image Turbo, the recommended 1536x1536
        bestSize: '1536x1536',
        serverArgs: Object.freeze(['--cfg-scale', '4.0', '--diffusion-fa']),
        files: Object.freeze([
            Object.freeze({ repo: 'leejet/Z-Image-GGUF', file: 'z_image-Q8_0.gguf', saveAs: 'z_image-Q8_0.gguf', argName: '--diffusion-model' }),
            Object.freeze({ ...QWEN3_4B_INSTRUCT, argName: '--llm', alternatives: Object.freeze([QWEN3_4B]) }),
            Object.freeze({ repo: 'Comfy-Org/Z-Image-Turbo', file: 'split_files/vae/ae.safetensors', saveAs: 'z_image_ae.safetensors', argName: '--vae' }),
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: 'Apache License 2.0 (Z-Image, Tongyi-MAI; GGUF by leejet)', url: HF + '/leejet/Z-Image-GGUF', applies: 'z_image-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (Qwen3 4B Instruct 2507; GGUF by Unsloth)', url: HF + '/unsloth/Qwen3-4B-Instruct-2507-GGUF', applies: 'Qwen3-4B-Instruct-2507-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (the FLUX.1 VAE, as Comfy-Org packs it for Z-Image Turbo)', url: HF + '/Comfy-Org/Z-Image-Turbo', applies: 'z_image_ae.safetensors' }),
        ]),
    }),
    // v0.8.19.56 ("Qwen-Image-2.1"): as stable-diffusion.cpp's docs/qwen_image_2.1.md runs it: leejet's GGUF of the
    // diffusion model, the Qwen3-VL 8B Instruct text encoder (--llm; Qwen's own GGUF, Q4_K_M as the guide) and its vision part
    // (--llm_vision, for drawing from reference images), and its own VAE (not the earlier Qwen Image's); cfg-scale 6, euler, 20 steps.
    // --offload-to-cpu as the guide's example: the parts wait in the PC's memory and only the one at work is on the GPU. The model
    // and its VAE are under the Qwen Research License Agreement; the text encoder is Apache 2.0.
    Object.freeze({
        id: 'qwen-image-2.1',
        label: 'Qwen-Image 2.1 (pictures with text and editing from reference images; 1024x1024, 20 steps; about 14.2 GB; 16 GB of VRAM or more; Qwen Research License)',
        recommended: false,
        minVramMiB: 15 * 1024, // a 16 GB card reports a little under 16384 MiB (16376 and so on)
        defaults: { size: '1024x1024', steps: 20, cfgScale: 6 },
        // v0.8.19.77 (the largest it draws is the size it is best at): the Qwen-Image 2.1 model card: native 2K, default 2048x2048
        bestSize: '2048x2048',
        serverArgs: Object.freeze(['--cfg-scale', '6.0', '--sampling-method', 'euler', '--diffusion-fa', '--offload-to-cpu']),
        files: Object.freeze([
            Object.freeze({ repo: 'leejet/Qwen-Image-2.1-GGUF', file: 'qwen_image_2.1-Q8_0.gguf', saveAs: 'qwen_image_2.1-Q8_0.gguf', argName: '--diffusion-model' }),
            Object.freeze({ repo: 'Qwen/Qwen3-VL-8B-Instruct-GGUF', file: 'Qwen3VL-8B-Instruct-Q4_K_M.gguf', saveAs: 'Qwen3VL-8B-Instruct-Q4_K_M.gguf', argName: '--llm' }),
            Object.freeze({ repo: 'Qwen/Qwen3-VL-8B-Instruct-GGUF', file: 'mmproj-Qwen3VL-8B-Instruct-Q8_0.gguf', saveAs: 'mmproj-Qwen3VL-8B-Instruct-Q8_0.gguf', argName: '--llm_vision' }),
            Object.freeze({ repo: 'Comfy-Org/Qwen-Image-2.1', file: 'vae/qwen_image_2.1_vae_bf16.safetensors', saveAs: 'qwen_image_2.1_vae_bf16.safetensors', argName: '--vae' }),
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: 'Qwen Research License Agreement (Qwen-Image 2.1, Qwen; GGUF by leejet)', url: HF + '/Qwen/Qwen-Image-2.1/blob/main/LICENSE', applies: 'qwen_image_2.1-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (Qwen3-VL 8B Instruct, Qwen)', url: HF + '/Qwen/Qwen3-VL-8B-Instruct-GGUF', applies: 'Qwen3VL-8B-Instruct-Q4_K_M.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (the vision part of Qwen3-VL 8B Instruct, Qwen)', url: HF + '/Qwen/Qwen3-VL-8B-Instruct-GGUF', applies: 'mmproj-Qwen3VL-8B-Instruct-Q8_0.gguf' }),
            Object.freeze({ name: 'Qwen Research License Agreement (the Qwen-Image 2.1 VAE, as Comfy-Org packs it)', url: HF + '/Comfy-Org/Qwen-Image-2.1', applies: 'qwen_image_2.1_vae_bf16.safetensors' }),
        ]),
    }),
    // v0.8.17.6 (FLUX.3 Image Klein among the first choices): stable-diffusion.cpp runs it from its master of 2026-10-15
    // (PR 2143, docs/flux3.md): the GGUF transformer (leejet's), the Qwen3-VL 4B Instruct text encoder (--llm) and the FLUX.2 VAE;
    // cfg-scale 1.0, 16 steps, euler. Its weights are under the FLUX Kommunity License (non-commercial, and commercial output for
    // small businesses); the text encoder and the VAE are Apache 2.0.
    Object.freeze({
        id: 'flux-3-image-klein',
        label: 'FLUX.3 Image Klein (photographs and pictures; 1024x1024, 16 steps; about 10.8 GB; 12 GB of VRAM or more; FLUX Kommunity License)',
        recommended: false,
        minVramMiB: 12 * 1024,
        defaults: { size: '1024x1024', steps: 16, cfgScale: 1 },
        // v0.8.19.77 (the largest it draws is the size it is best at): Black Forest Labs, FLUX 3 Image Klein: native 4K, as the full FLUX 3 Image
        bestSize: '4096x4096',
        serverArgs: Object.freeze(['--cfg-scale', '1.0', '--sampling-method', 'euler', '--diffusion-fa']),
        files: Object.freeze([
            Object.freeze({ repo: 'leejet/flux-3-image-klein-GGUF', file: 'flux3-image-klein-Q8_0.gguf', saveAs: 'flux3-image-klein-Q8_0.gguf', argName: '--diffusion-model' }),
            Object.freeze({ ...QWEN3_VL_4B, argName: '--llm' }),
            Object.freeze({ repo: 'unsloth/FLUX.2-VAE', file: 'split_files/vae/flux2-vae.safetensors', saveAs: 'flux2-vae.safetensors', argName: '--vae' }),
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: 'FLUX Kommunity License v1.0 (FLUX.3 Image Klein, Black Forest Labs: non-commercial use, and commercial output for those under US$5M a year; GGUF by leejet)', url: HF + '/black-forest-labs/flux-3-image-klein', applies: 'flux3-image-klein-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (Qwen3-VL 4B Instruct; GGUF by Unsloth)', url: HF + '/unsloth/Qwen3-VL-4B-Instruct-GGUF', applies: 'Qwen3-VL-4B-Instruct-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (the FLUX.2 VAE, Black Forest Labs)', url: HF + '/unsloth/FLUX.2-VAE', applies: 'flux2-vae.safetensors' }),
        ]),
    }),
    // T157 (Krea 2 Turbo on this PC, not by an API key): Krea's open weights, as stable-diffusion.cpp's docs/models/krea2.md runs
    // them (Krea2 since its 2026-06-25 release): the Turbo GGUF that guide links (realrebelai's quantization of krea/Krea-2-Turbo;
    // Krea's own repository is gated), the Qwen3-VL 4B Instruct text encoder (--llm; FLUX.3 Image Klein's file, not downloaded
    // twice) and the Wan 2.1 VAE; cfg-scale 1 (no guidance), 8 steps, euler (its recipe krea2-turbo). Its card: 1024 to 2048 on a
    // side. The diffusion model is 13.6 GB: --offload-to-cpu as Qwen-Image 2.1, the parts wait in the PC's memory.
    // contentFilter: the Krea 2 Community License (4.2) has whoever deploys the model filter what it makes (content-filter.js):
    // the same Qwen3-VL 4B with its vision part, run on the CPU by llama.cpp's llama-server, checks every prompt and picture.
    Object.freeze({
        id: 'krea-2-turbo',
        label: 'Krea 2 Turbo (photographs and pictures; 1024x1024, 8 steps; about 18.2 GB and 0.8 GB for its content filter; 16 GB of VRAM or more; Krea 2 Community License; every picture is checked on the CPU)',
        recommended: false,
        minVramMiB: 15 * 1024, // a 16 GB card reports a little under 16384 MiB
        defaults: { size: '1024x1024', steps: 8, cfgScale: 1 },
        // v0.8.19.77 (the largest it draws is the size it is best at): Krea 2's card (T157): the Turbo model draws from 1k to 2k
        bestSize: '2048x2048',
        serverArgs: Object.freeze(['--cfg-scale', '1.0', '--sampling-method', 'euler', '--diffusion-fa', '--offload-to-cpu']),
        files: Object.freeze([
            Object.freeze({ repo: 'realrebelai/KREA-2_GGUFs', file: 'TURBO/Krea-2-Turbo-Q8_0.gguf', saveAs: 'Krea-2-Turbo-Q8_0.gguf', argName: '--diffusion-model' }),
            Object.freeze({ ...QWEN3_VL_4B, argName: '--llm' }),
            Object.freeze({ repo: 'Comfy-Org/Wan-2.1', file: 'split_files/vae/wan_2.1_vae.safetensors', saveAs: 'wan_2.1_vae.safetensors', argName: '--vae' }),
        ]),
        contentFilter: Object.freeze({
            model: QWEN3_VL_4B,
            mmproj: Object.freeze({ repo: 'unsloth/Qwen3-VL-4B-Instruct-GGUF', file: 'mmproj-F16.gguf', saveAs: 'mmproj-Qwen3-VL-4B-Instruct-F16.gguf' }),
            licenses: Object.freeze([
                Object.freeze({ name: 'Apache License 2.0 (the vision part of Qwen3-VL 4B Instruct; GGUF by Unsloth)', url: HF + '/unsloth/Qwen3-VL-4B-Instruct-GGUF', applies: 'mmproj-Qwen3-VL-4B-Instruct-F16.gguf' }),
                Object.freeze({ name: llamaCpp.LICENSE.terms + ' (llama.cpp, ggml-org: its llama-server runs the filter on the CPU)', url: llamaCpp.LICENSE.url, applies: 'llama-server' }),
            ]),
        }),
        licenses: Object.freeze([
            Object.freeze({ name: 'Krea 2 Community License Agreement v.1 (Krea 2 Turbo, Krea; GGUF by realrebelai): commercial use only under US$1M of yearly revenue; you must filter prohibited, harmful or unlawful content (this setup adds a filter)', url: 'https://github.com/krea-ai/krea-2/blob/main/docs/KREA-2-COMMUNITY-LICENSE', applies: 'Krea-2-Turbo-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (Qwen3-VL 4B Instruct; GGUF by Unsloth)', url: HF + '/unsloth/Qwen3-VL-4B-Instruct-GGUF', applies: 'Qwen3-VL-4B-Instruct-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (the Wan 2.1 VAE, as Comfy-Org packs it)', url: HF + '/Comfy-Org/Wan-2.1', applies: 'wan_2.1_vae.safetensors' }),
        ]),
    }),
    // v0.8.17.6: FLUX.2 [klein] 4B, as stable-diffusion.cpp's docs/flux2.md runs it: the GGUF model, Qwen3 4B (--llm) and
    // the FLUX.2 VAE; cfg-scale 1.0, 4 steps. Everything Apache 2.0.
    Object.freeze({
        id: 'flux-2-klein-4b',
        label: 'FLUX.2 [klein] 4B (fast; 1024x1024, 4 steps; about 8.9 GB; 10 GB of VRAM or more)',
        recommended: false,
        minVramMiB: 10 * 1024,
        defaults: { size: '1024x1024', steps: 4, cfgScale: 1 },
        // v0.8.19.77 (the largest it draws is the size it is best at): Black Forest Labs, FLUX.2 [klein] 4B: up to 4 MP, recommended about 1 to 2 MP (1408x1408 is 1.98 MP)
        bestSize: '1408x1408',
        serverArgs: Object.freeze(['--cfg-scale', '1.0', '--diffusion-fa']),
        files: Object.freeze([
            Object.freeze({ repo: 'unsloth/FLUX.2-klein-4B-GGUF', file: 'flux-2-klein-4b-Q8_0.gguf', saveAs: 'flux-2-klein-4b-Q8_0.gguf', argName: '--diffusion-model' }),
            Object.freeze({ ...QWEN3_4B, argName: '--llm', alternatives: Object.freeze([QWEN3_4B_INSTRUCT]) }), // v0.8.19.9
            Object.freeze({ repo: 'unsloth/FLUX.2-VAE', file: 'split_files/vae/flux2-vae.safetensors', saveAs: 'flux2-vae.safetensors', argName: '--vae' }),
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: 'Apache License 2.0 (FLUX.2 [klein] 4B, Black Forest Labs; GGUF by Unsloth)', url: HF + '/unsloth/FLUX.2-klein-4B-GGUF', applies: 'flux-2-klein-4b-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (Qwen3 4B, Qwen)', url: HF + '/Qwen/Qwen3-4B-GGUF', applies: 'Qwen3-4B-Q8_0.gguf' }),
            Object.freeze({ name: 'Apache License 2.0 (the FLUX.2 VAE, Black Forest Labs)', url: HF + '/unsloth/FLUX.2-VAE', applies: 'flux2-vae.safetensors' }),
        ]),
    }),
    Object.freeze({
        id: 'sdxl-base-1.0',
        label: 'Stable Diffusion XL 1.0 base (1024x1024; about 7.3 GB; 8 GB of VRAM or more)',
        recommended: false,
        minVramMiB: 8 * 1024,
        defaults: { size: '1024x1024', steps: 25 },
        // v0.8.19.77 (the largest it draws is the size it is best at): Stability AI, SDXL 1.0: made for 1024x1024 (about 1 MP)
        bestSize: '1024x1024',
        files: Object.freeze([
            Object.freeze({ repo: 'stabilityai/stable-diffusion-xl-base-1.0', file: 'sd_xl_base_1.0.safetensors', saveAs: 'sd_xl_base_1.0.safetensors', argName: '-m' }),
            // the fp16 VAE fix: the base checkpoint's VAE breaks in fp16 (stable-diffusion.cpp's own example uses this file)
            Object.freeze({ repo: 'madebyollin/sdxl-vae-fp16-fix', file: 'sdxl_vae.safetensors', saveAs: 'sdxl_vae-fp16-fix.safetensors', argName: '--vae' }),
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: 'CreativeML Open RAIL++-M License (Stability AI)', url: HF + '/stabilityai/stable-diffusion-xl-base-1.0/blob/main/LICENSE.md', applies: 'sd_xl_base_1.0.safetensors' }),
            Object.freeze({ name: 'MIT License (madebyollin)', url: HF + '/madebyollin/sdxl-vae-fp16-fix', applies: 'sdxl_vae-fp16-fix.safetensors' }),
        ]),
    }),
    Object.freeze({
        id: 'sd-1.5',
        label: 'Stable Diffusion 1.5 (512x512; lighter; about 4.3 GB; 4 GB of VRAM or more)',
        recommended: false,
        minVramMiB: 4 * 1024,
        defaults: { size: '512x512', steps: 20 },
        // v0.8.19.77 (the largest it draws is the size it is best at): Stability AI / RunwayML, Stable Diffusion 1.5: trained at 512x512
        bestSize: '512x512',
        files: Object.freeze([
            Object.freeze({ repo: 'stable-diffusion-v1-5/stable-diffusion-v1-5', file: 'v1-5-pruned-emaonly.safetensors', saveAs: 'v1-5-pruned-emaonly.safetensors', argName: '-m' }),
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: 'CreativeML OpenRAIL-M License', url: HF + '/stable-diffusion-v1-5/stable-diffusion-v1-5/blob/main/README.md', applies: 'v1-5-pruned-emaonly.safetensors' }),
        ]),
    }),
    // v0.8.19.116: WAI-illustrious-SDXL (WAI0731), an anime checkpoint of the Illustrious line on SDXL; the newest version
    // (v17 when this was written; CivitAI lists it on civitai.red). Its VAE is built in; the fp16-safe SDXL VAE is given as
    // the SDXL entry gives it. Its page: Euler a, about 28 steps, CFG 5 to 7; Danbooru tags.
    Object.freeze({
        id: 'wai-illustrious-sdxl',
        label: 'WAI-illustrious-SDXL (anime; SDXL, the newest version from CivitAI; 1024x1024, 28 steps; about 6.8 GB; 8 GB of VRAM or more; Fair AI Public License; may need a CivitAI API key)',
        recommended: false,
        minVramMiB: 8 * 1024,
        defaults: { size: '1024x1024', steps: 28, cfgScale: 6 },
        // v0.8.19.119 (1024x1536 was refused): up to the area of 1024x1536, the portrait size the Illustrious line's pages use
        // (0.8.19.116 had about 1 MP, 1024x1024). Larger than 1 MP an SDXL model may draw a figure twice.
        bestSize: '1024x1536',
        serverArgs: ILLUSTRIOUS_ARGS(6),
        promptStyle: 'danbooru-tags',
        files: Object.freeze([
            Object.freeze({ civitai: Object.freeze({ modelId: 827184, site: 'red' }), saveAs: 'wai-illustrious-sdxl.safetensors', argName: '-m' }),
            SDXL_VAE_FIX,
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: 'Fair AI Public License 1.0-SD (WAI-illustrious-SDXL, WAI0731; on Illustrious XL); CivitAI model 827184', url: FAIPL, applies: 'wai-illustrious-sdxl.safetensors' }),
            SDXL_VAE_LICENSE,
        ]),
    }),
    // v0.8.19.116: JANKU Trained + Chenkin & NoobAI + RouWei Illustrious XL (janxd), the newest version (v7.77 when this was
    // written). Its page names no v-prediction and its settings are an eps model's (Euler / Euler a, 25 to 30 steps, CFG 3 to 5),
    // so no --prediction; stable-diffusion.cpp also tells a v-prediction SDXL file by its own key. Under the NoobAI-XL 1.0 License.
    Object.freeze({
        id: 'janku-noobai-rouwei',
        label: 'JANKU Trained + NoobAI + RouWei Illustrious XL (anime; SDXL, the newest version from CivitAI; 1024x1024, 30 steps; about 6.8 GB; 8 GB of VRAM or more; NoobAI-XL License: non-commercial; may need a CivitAI API key)',
        recommended: false,
        minVramMiB: 8 * 1024,
        defaults: { size: '1024x1024', steps: 30, cfgScale: 5 },
        // v0.8.19.119: up to the area of 1024x1536, which its page recommends (0.8.19.116 had 1024x1024)
        bestSize: '1024x1536',
        serverArgs: ILLUSTRIOUS_ARGS(5),
        promptStyle: 'danbooru-tags',
        files: Object.freeze([
            Object.freeze({ civitai: Object.freeze({ modelId: 1277670 }), saveAs: 'janku-noobai-rouwei.safetensors', argName: '-m' }),
            SDXL_VAE_FIX,
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: 'NoobAI-XL 1.0 License and the JANKU Checkpoint License & Terms of Service (non-commercial; janxd); CivitAI model 1277670', url: 'https://civitai.com/models/1277670', applies: 'janku-noobai-rouwei.safetensors' }),
            SDXL_VAE_LICENSE,
        ]),
    }),
    // v0.8.19.116: Nova Anime XL (Crody), its Illustrious versions only (the model also has Pony versions): the newest IL
    // version (IL v15 and later). Euler a, 20 to 30 steps, CFG 4 to 6; Danbooru tags with its quality tags.
    Object.freeze({
        id: 'nova-anime-xl-il',
        label: 'Nova Anime XL, Illustrious (anime; SDXL, the newest IL version from CivitAI; 1024x1024, 28 steps; about 6.8 GB; 8 GB of VRAM or more; Fair AI Public License; may need a CivitAI API key)',
        recommended: false,
        minVramMiB: 8 * 1024,
        defaults: { size: '1024x1024', steps: 28, cfgScale: 5 },
        // v0.8.19.119: up to the area of 1024x1536, as the other anime SDXL checkpoints (0.8.19.116 had 1024x1024)
        bestSize: '1024x1536',
        serverArgs: ILLUSTRIOUS_ARGS(5),
        promptStyle: 'danbooru-tags',
        files: Object.freeze([
            Object.freeze({ civitai: Object.freeze({ modelId: 376130, baseModel: 'Illustrious' }), saveAs: 'nova-anime-xl-il.safetensors', argName: '-m' }),
            SDXL_VAE_FIX,
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: 'Fair AI Public License 1.0-SD (Nova Anime XL, Crody; on Illustrious XL); CivitAI model 376130', url: FAIPL, applies: 'nova-anime-xl-il.safetensors' }),
            SDXL_VAE_LICENSE,
        ]),
    }),
    // v0.8.19.116: Anima (CircleStone Labs and Comfy Org), a 2B anime model on Cosmos-Predict2 with Qwen3 0.6B as its text
    // encoder and the Qwen-Image VAE, as stable-diffusion.cpp's docs/models/anima.md runs it (--diffusion-model, --llm, --vae).
    // Turbo, the distilled version its card recommends to start with: CFG 1, 8 to 12 steps, 512x512 to 1536x1536. The Base
    // version (for training LoRAs) is not offered.
    Object.freeze({
        id: 'anima-2b-turbo',
        label: 'Anima Turbo 2B (anime and illustration; fast; 1024x1024, 10 steps; about 5.6 GB; 6 GB of VRAM or more; CircleStone Labs Non-Commercial License)',
        recommended: false,
        minVramMiB: 6 * 1024,
        defaults: { size: '1024x1024', steps: 10, cfgScale: 1 },
        // v0.8.19.116: Anima's card: resolutions between 512x512 and 1536x1536
        bestSize: '1536x1536',
        serverArgs: Object.freeze(['--cfg-scale', '1.0', '--sampling-method', 'euler']),
        promptStyle: 'tags-and-text',
        files: Object.freeze([
            Object.freeze({ repo: 'circlestone-labs/Anima', file: 'split_files/diffusion_models/anima-turbo-v1.0.safetensors', saveAs: 'anima-turbo-v1.0.safetensors', argName: '--diffusion-model' }),
            ANIMA_TEXT_ENCODER,
            ANIMA_VAE,
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: ANIMA_LICENSE.replace('(', '(Anima Turbo v1.0, CircleStone Labs; '), url: HF + '/circlestone-labs/Anima/blob/main/LICENSE.md', applies: 'anima-turbo-v1.0.safetensors' }),
            ...ANIMA_PARTS_LICENSES,
        ]),
    }),
    // v0.8.19.116: Anima Aesthetic, the version fine-tuned for a steadier, finer default style: Anima's general settings
    // (CFG 4 to 5, 30 to 50 steps; Euler suits it). The text encoder and the VAE are Turbo's (not downloaded twice).
    Object.freeze({
        id: 'anima-2b-aesthetic',
        label: 'Anima Aesthetic 2B (anime and illustration; a finer default style; 1024x1024, 30 steps; about 5.6 GB; 6 GB of VRAM or more; CircleStone Labs Non-Commercial License)',
        recommended: false,
        minVramMiB: 6 * 1024,
        defaults: { size: '1024x1024', steps: 30, cfgScale: 4 },
        // v0.8.19.116: Anima's card: resolutions between 512x512 and 1536x1536
        bestSize: '1536x1536',
        serverArgs: Object.freeze(['--cfg-scale', '4.0', '--sampling-method', 'euler']),
        promptStyle: 'tags-and-text',
        files: Object.freeze([
            Object.freeze({ repo: 'circlestone-labs/Anima', file: 'split_files/diffusion_models/anima-aesthetic-v1.0.safetensors', saveAs: 'anima-aesthetic-v1.0.safetensors', argName: '--diffusion-model' }),
            ANIMA_TEXT_ENCODER,
            ANIMA_VAE,
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: ANIMA_LICENSE.replace('(', '(Anima Aesthetic v1.0, CircleStone Labs; '), url: HF + '/circlestone-labs/Anima/blob/main/LICENSE.md', applies: 'anima-aesthetic-v1.0.safetensors' }),
            ...ANIMA_PARTS_LICENSES,
        ]),
    }),
    // v0.8.19.116: Anima-Expanded 3.8B (Anima's 40 layers expanded to 52), the version with Anima's own Qwen3 0.6B text encoder
    // (v1.1 when this was written): the same three parts as Anima 2B, the text encoder and the VAE shared. stable-diffusion.cpp
    // counts Anima's layers from the file (anima.hpp, detect_from_weights), so the 52 layers need no setting. Its page: 832x1216
    // to start with, CFG 4 to 7, 28 to 50 steps. The Qwen3.5 4B version needs ComfyUI's own nodes and is not offered.
    Object.freeze({
        id: 'anima-expanded-3.8b',
        label: 'Anima-Expanded 3.8B (anime and illustration; Anima with 52 layers; 832x1216, 30 steps; about 8.4 GB; 10 GB of VRAM or more; CircleStone Labs Non-Commercial License; may need a CivitAI API key)',
        recommended: false,
        minVramMiB: 10 * 1024,
        defaults: { size: '832x1216', steps: 30, cfgScale: 5 },
        // v0.8.19.116: Anima's resolutions (512x512 to 1536x1536), as the model it was expanded from
        bestSize: '1536x1536',
        serverArgs: Object.freeze(['--cfg-scale', '5.0', '--sampling-method', 'euler']),
        promptStyle: 'tags-and-text',
        files: Object.freeze([
            Object.freeze({ civitai: Object.freeze({ modelId: 2910974 }), saveAs: 'anima-expanded-3.8b.safetensors', argName: '--diffusion-model' }),
            ANIMA_TEXT_ENCODER,
            ANIMA_VAE,
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: ANIMA_LICENSE.replace('(', '(Anima-Expanded 3.8B, a derivative of Anima; CivitAI model 2910974; '), url: 'https://civitai.com/models/2910974', applies: 'anima-expanded-3.8b.safetensors' }),
            ...ANIMA_PARTS_LICENSES,
        ]),
    }),
    // v0.8.19.120 : JANIMA v1.0 (janxd), a fine-tune of Anima Base v1.0 (2B) for sharper details, cleaner
    // anatomy and more coherent compositions; its diffusion model with Anima's text encoder and VAE (shared). CivitAI's model 2642932
    // also has a later 2.9B version (Anima-2.9B), so the 2B v1 is pinned (version 2967640). Its page: CFG about 5, 24 to 30 steps,
    // 512x512 to 1536x1536; er_sde, which stable-diffusion.cpp does not have, so Euler as the other Anima entries.
    Object.freeze({
        id: 'janima-v1',
        label: 'JANIMA v1.0 (anime and illustration; a fine-tune of Anima 2B; 1024x1024, 28 steps; about 5.6 GB; 6 GB of VRAM or more; CircleStone Labs Non-Commercial License; may need a CivitAI API key)',
        recommended: false,
        minVramMiB: 6 * 1024,
        defaults: { size: '1024x1024', steps: 28, cfgScale: 5 },
        // v0.8.19.120: its page: 512x512 to 1536x1536 (as Anima)
        bestSize: '1536x1536',
        serverArgs: Object.freeze(['--cfg-scale', '5.0', '--sampling-method', 'euler']),
        promptStyle: 'tags-and-text',
        files: Object.freeze([
            Object.freeze({ civitai: Object.freeze({ modelId: 2642932, versionId: 2967640 }), saveAs: 'janima-v1.safetensors', argName: '--diffusion-model' }),
            ANIMA_TEXT_ENCODER,
            ANIMA_VAE,
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: ANIMA_LICENSE.replace('(', '(JANIMA v1.0, janxd, a fine-tune of Anima; CivitAI model 2642932; '), url: 'https://civitai.com/models/2642932', applies: 'janima-v1.safetensors' }),
            ...ANIMA_PARTS_LICENSES,
        ]),
    }),
    // v0.8.19.120 : IllustMixLuminous v1 (Noginowa), a Japanese merge on Illustrious-XL v0.1 with its VAE
    // built in, from its author's Hugging Face repository (the v1 file, as asked; v2 and v2.1 are there too). Its card: compatible
    // with Illustrious-XL v0.1, CFG 3 to 7 (CLIP skip 2, which an SDXL model uses in stable-diffusion.cpp anyway).
    Object.freeze({
        id: 'illustmixluminous-v1',
        label: 'IllustMixLuminous v1 (anime; SDXL, a Japanese Illustrious merge; 1024x1024, 28 steps; about 7.3 GB; 8 GB of VRAM or more; Fair AI Public License)',
        recommended: false,
        minVramMiB: 8 * 1024,
        defaults: { size: '1024x1024', steps: 28, cfgScale: 5 },
        // v0.8.19.120: up to the area of 1024x1536, as the other anime SDXL checkpoints (v0.8.19.119)
        bestSize: '1024x1536',
        serverArgs: ILLUSTRIOUS_ARGS(5),
        promptStyle: 'danbooru-tags',
        files: Object.freeze([
            Object.freeze({ repo: 'Noginowa/IllustMixLuminous', file: 'IllustMixLuminous_v1.safetensors', saveAs: 'IllustMixLuminous_v1.safetensors', argName: '-m' }),
            SDXL_VAE_FIX,
        ]),
        licenses: Object.freeze([
            Object.freeze({ name: 'Fair AI Public License 1.0-SD (IllustMixLuminous, Noginowa; on Illustrious-XL v0.1)', url: HF + '/Noginowa/IllustMixLuminous', applies: 'IllustMixLuminous_v1.safetensors' }),
            SDXL_VAE_LICENSE,
        ]),
    }),
]);

function catalogEntry(id) {
    return CATALOG.find((entry) => entry.id === id) || null;
}

/** Every license an entry's download is under: its files', and its content filter's (T157), in that order. The one list of the command line and the window. */
function entryLicenses(entry) {
    return [...entry.licenses, ...(entry.contentFilter ? entry.contentFilter.licenses : [])];
}

/** The lines that show a catalogue entry's licenses (the user agrees to them before anything is downloaded). */
function licenseLines(entry) {
    return [
        'The model "' + entry.id + '" is distributed under:',
        ...entryLicenses(entry).map((license) => '  - ' + license.name + ' (' + license.applies + '): ' + license.url), // T157: and its content filter's
        ...civitaiLicenseLines(entry), // v0.8.19.116
        'Read them. Downloading means you agree to them (--accept-license, or the check box in the window).',
    ];
}

/** v0.8.19.116: the line that says a model file comes from CivitAI (none for an entry from Hugging Face alone). */
function civitaiLicenseLines(entry) {
    return catalogFromCivitai(entry) ? ['Its model file comes from CivitAI (civitai.com or civitai.red): the newest version, checked by its SHA-256.'] : [];
}

/** Hugging Face's listing of a repository: each file's size and SHA-256 (from Git LFS). */
async function hfFile(repo, file, { fetchImpl = fetch } = {}) {
    let listing;
    try { listing = await fetchJson(hfTreeUrl(repo, file), { fetchImpl }); }
    catch (error) { throw hfListingError(error, repo, file); }
    const item = Array.isArray(listing) ? listing.find((entry) => entry && entry.path === file) : null;
    if (!item) throw new Error(HF + '/' + repo + ' has no file ' + file + ' any more; download the model yourself and give it with --model.');
    return { url: HF + '/' + repo + '/resolve/main/' + file, ...hfPublished(item) };
}

/** v0.8.17.6: the listing that holds a file: a file in a folder is listed with the folder's tree (the top lists only its own entries). */
function hfTreeUrl(repo, file) {
    const folder = file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '';
    return HF + '/api/models/' + repo + '/tree/main' + (folder ? '/' + folder.split('/').map(encodeURIComponent).join('/') : '');
}

/**
 * The error to give for a listing that could not be read: what the user does about a repository not shown or gone, else the error as
 * it is. Hugging Face answers 401/403 for a gated repository, a private one and one taken down alike (T307, audit A722-01: the
 * answer alone is no sign of terms to accept), so the page is the user's to open.
 */
function hfListingError(error, repo, file) {
    if (error.status === 401 || error.status === 403) return new Error(HF + '/' + repo + ' did not show its files (HTTP ' + error.status + '): it is gated (terms to accept), private, or taken down. Open that page to see which; download ' + file + ' yourself from it when you can, and give it with --model.');
    if (error.status === 404) return new Error(HF + '/' + repo + ' was not found (HTTP 404): the repository moved or was taken down. Download the model yourself and give it with --model.');
    return error;
}

/** A listed file's published size and SHA-256 (the Git LFS ones; null when the listing has none). */
function hfPublished(item) {
    const sha256 = item.lfs && typeof item.lfs.oid === 'string' && /^[0-9a-f]{64}$/u.test(item.lfs.oid) ? item.lfs.oid : null;
    const size = Number.isFinite(Number(item.size)) ? Number(item.size) : (item.lfs && Number.isFinite(Number(item.lfs.size)) ? Number(item.lfs.size) : null);
    return { size, sha256 };
}

/**
 * v0.8.19.116: a file on disk that is the published one: its size when published, its SHA-256 when published and asked
 * (a CivitAI file publishes no exact size, so its SHA-256 is always checked).
 */
async function wholeFile(dest, published, { fsImpl, verifyExisting }) {
    try {
        const stat = fsImpl.statSync(dest);
        if (published.size === null) return Boolean(published.sha256) && await fileSha256(dest, fsImpl) === published.sha256;
        if (stat.size !== published.size) return false;
        return !verifyExisting || !published.sha256 || await fileSha256(dest, fsImpl) === published.sha256;
    } catch { return false; }
}

/**
 * Downloads a catalogue entry's files into `dir` (a file already there with the published size and SHA-256 is kept).
 * Resolves to { modelArgs, modelName, defaults, serverArgs, files: [{ path, downloaded }], sources?, contentFilter? }.
 * v0.8.19.116: a CivitAI file (`civitaiKey` for the files that need it; `catalogFile`, the file downloaded in the browser
 * instead), and `sources`: what was taken from CivitAI (its site, model, version and file).
 * T157: an entry with a content filter has its checker's files placed too: `contentFilter: { model, mmproj }`, their paths.
 */
async function downloadCatalogModel(entry, dir, { fetchImpl = fetch, log = () => {}, fsImpl = fs, verifyExisting = true, download = {}, civitaiKey = '', catalogFile = '' } = {}) {
    fsImpl.mkdirSync(dir, { recursive: true });
    const how = { fetchImpl, log, fsImpl, verifyExisting, download, civitaiKey: String(civitaiKey || '').trim(), catalogFile: String(catalogFile || '').trim() };
    const { modelArgs, files, sources } = await placeEntryFiles(entry, dir, how);
    const contentFilter = entry.contentFilter ? { contentFilter: await placeContentFilter(entry.contentFilter, dir, how, files) } : {};
    return { modelArgs, modelName: entry.id, defaults: { ...entry.defaults }, serverArgs: catalogServerArgs(entry), files, ...(sources.length ? { sources } : {}), ...contentFilter };
}

/** An entry's files placed in `dir` (Hugging Face or CivitAI): sd-server's arguments that name them, the files, what was taken from CivitAI. */
async function placeEntryFiles(entry, dir, how) {
    const modelArgs = [], files = [], sources = [];
    for (const spec of entry.files) {
        const placed = spec.civitai ? await placeCivitaiFile(spec, dir, how) : await placeHfFile(spec, dir, how);
        modelArgs.push(spec.argName, placed.dest);
        files.push({ path: placed.dest, downloaded: placed.downloaded });
        if (placed.source) sources.push(placed.source);
    }
    return { modelArgs, files, sources };
}

/** T157: the content filter's model and vision part (the model is the entry's own text encoder, so it is here already). */
async function placeContentFilter(filter, dir, how, files) {
    const placed = {};
    for (const part of ['model', 'mmproj']) {
        const file = await placeHfFile(filter[part], dir, how);
        if (!files.some((item) => item.path === file.dest)) files.push({ path: file.dest, downloaded: file.downloaded });
        placed[part] = file.dest;
    }
    return placed;
}

/** v0.8.19.116: sd-server's start arguments of an entry (its own, then --prediction for a v-prediction checkpoint). */
function catalogServerArgs(entry) {
    return [...(entry.serverArgs || []), ...(entry.prediction ? ['--prediction', entry.prediction] : [])];
}

/** A Hugging Face file of an entry: kept when whole, else an alternative that is here (v0.8.19.9), else downloaded. */
async function placeHfFile(spec, dir, how) {
    const { fetchImpl, log, fsImpl, download } = how;
    let dest = path.join(dir, spec.saveAs);
    const published = await hfFile(spec.repo, spec.file, { fetchImpl });
    let keep = await wholeFile(dest, published, how);
    // v0.8.19.9: one that may stand in for it, when it is here and this one is not
    if (!keep) for (const alternative of spec.alternatives || []) {
        const other = path.join(dir, alternative.saveAs);
        if (!fsImpl.existsSync(other)) continue;
        if (await wholeFile(other, await hfFile(alternative.repo, alternative.file, { fetchImpl }), how)) {
            log(alternative.saveAs + ' is already here and is used for ' + spec.saveAs + ' (the same Qwen3 4B text encoder; nothing is downloaded)');
            dest = other; keep = 'alternative'; break;
        }
    }
    if (keep === true) { log(spec.saveAs + ' is already here (' + formatBytes(published.size) + ')'); }
    else if (keep) { /* the alternative, said above */ }
    else {
        log('Downloading ' + spec.repo + '/' + spec.file + (published.size !== null ? ' (' + formatBytes(published.size) + ')' : '') + ' ...');
        // v0.8.15.175: curl (IPv4 first, four segments for a big file) when the PC has it; the progress with the speed and the time left
        const result = await downloadFile(published.url, dest, { fetchImpl, expectedSize: published.size, sha256: published.sha256, fsImpl, ...download, onProgress: progressLogger(log, { name: spec.saveAs, live: download.live }) });
        log(spec.saveAs + ': ' + formatBytes(result.bytes) + (published.sha256 ? ', SHA-256 checked' : '') + (result.resumed ? ' (continued an earlier download)' : '') + ' (' + result.method + (result.segments > 1 ? ', ' + result.segments + ' segments' : '') + ')');
    }
    return { dest, downloaded: !keep };
}

/**
 * v0.8.19.116: a CivitAI file of an entry: the file at hand (--catalog-file) when given; else the version CivitAI names
 * (kept when the file on disk has its SHA-256, else downloaded under the entry's own file name, so a newer version
 * replaces an older one).
 */
async function placeCivitaiFile(spec, dir, how) {
    const { fetchImpl, log, fsImpl, download } = how;
    if (how.catalogFile) {
        const dest = path.resolve(how.catalogFile);
        if (!fsImpl.existsSync(dest)) throw new Error('--catalog-file: ' + dest + ' is not there');
        log('Using the file at hand ' + dest + ' for ' + spec.saveAs + ' (downloaded by you; its version is not checked)');
        return { dest, downloaded: false, source: { atHand: dest } };
    }
    const published = await civitaiFile(spec, how);
    const dest = path.join(dir, spec.saveAs);
    const named = published.source.modelName + ' ' + published.source.versionName + ' (CivitAI model ' + published.source.modelId + ', version ' + published.source.versionId + ', ' + published.source.site + ')';
    log('CivitAI: the newest version is ' + named + ', file ' + published.source.file);
    if (await wholeFile(dest, published, how)) { log(spec.saveAs + ' is already here and is that version (SHA-256 checked)'); return { dest, downloaded: false, source: published.source }; }
    if (!published.sha256) log('Note: CivitAI gives no SHA-256 for this file, so it cannot be checked.');
    const url = await civitaiSignedUrl(published.url, how);
    log('Downloading ' + named + (published.approxSize ? ' (about ' + formatBytes(published.approxSize) + ')' : '') + ' ...');
    const result = await downloadFile(url, dest, { fetchImpl, expectedSize: null, sha256: published.sha256, fsImpl, ...download, onProgress: progressLogger(log, { name: spec.saveAs, live: download.live }) });
    log(spec.saveAs + ': ' + formatBytes(result.bytes) + (published.sha256 ? ', SHA-256 checked' : '') + (result.resumed ? ' (continued an earlier download)' : '') + ' (' + result.method + ')');
    return { dest, downloaded: true, source: published.source };
}

/** v0.8.19.116: the sites to ask for a CivitAI file, the entry's own first. */
function civitaiSites(spec) {
    const first = spec.civitai.site === 'red' ? 'red' : 'com';
    return [first, first === 'red' ? 'com' : 'red'];
}

/** v0.8.19.116: the Authorization header of the CivitAI API key (none without a key). */
function civitaiHeaders(key) { return key ? { authorization: 'Bearer ' + key } : {}; }

/**
 * v0.8.19.116: the CivitAI file of a catalogue entry as published: { url (CivitAI's download address), size: null,
 * approxSize, sha256, source: { site, modelId, modelName, versionId, versionName, file } }; each site is asked in turn.
 */
async function civitaiFile(spec, { fetchImpl, civitaiKey = '' }) {
    const headers = civitaiHeaders(civitaiKey);
    const failures = [];
    for (const site of civitaiSites(spec)) {
        const base = CIVITAI_SITES[site];
        let picked;
        try { picked = await civitaiVersion(base, spec, { fetchImpl, headers }); }
        catch (error) { failures.push(error.message); continue; }
        if (picked) return civitaiPublished(base, spec, picked);
        failures.push(base + ': no version of model ' + spec.civitai.modelId + ' with a model file (.safetensors)' + (spec.civitai.baseModel ? ' for ' + spec.civitai.baseModel : ''));
    }
    throw new Error('CivitAI\'s model ' + spec.civitai.modelId + ' could not be read: ' + failures.join('; ') + '. Download the file in your browser and give it with --catalog-file.');
}

/** v0.8.19.116: the version asked for, or the newest that fits, with its model file; null when none has one. */
async function civitaiVersion(base, spec, how) {
    if (spec.civitai.versionId) {
        const version = await fetchJson(base + '/api/v1/model-versions/' + spec.civitai.versionId, how);
        const file = civitaiModelFile(version && version.files);
        return file ? { model: { name: version.model && version.model.name }, version, file } : null;
    }
    const model = await fetchJson(base + '/api/v1/models/' + spec.civitai.modelId + '?nsfw=true', how);
    for (const version of Array.isArray(model && model.modelVersions) ? model.modelVersions : []) {
        if (spec.civitai.baseModel && version.baseModel !== spec.civitai.baseModel) continue;
        const file = civitaiModelFile(version.files);
        if (file) return { model, version, file };
    }
    return null;
}

/** v0.8.19.116: a version's model file: the primary .safetensors model file, else the first. */
function civitaiModelFile(files) {
    const models = (Array.isArray(files) ? files : []).filter((file) => file && file.type === 'Model' && /\.safetensors$/iu.test(String(file.name || '')));
    return models.find((file) => file.primary) || models[0] || null;
}

/** v0.8.19.116: what civitaiFile resolves to, from the version and file chosen. */
function civitaiPublished(base, spec, { model, version, file }) {
    const hash = file.hashes && typeof file.hashes.SHA256 === 'string' && /^[0-9A-Fa-f]{64}$/u.test(file.hashes.SHA256) ? file.hashes.SHA256.toLowerCase() : null;
    const approxSize = Number(file.sizeKB) > 0 ? Math.round(Number(file.sizeKB) * 1024) : null;
    const url = typeof file.downloadUrl === 'string' && /^https:\/\//u.test(file.downloadUrl) ? file.downloadUrl : base + '/api/download/models/' + version.id;
    return { url, size: null, approxSize, sha256: hash, source: { site: new URL(base).host, modelId: spec.civitai.modelId, modelName: String((model && model.name) || ''), versionId: version.id, versionName: String(version.name || ''), file: String(file.name) } };
}

/**
 * T54 (split from civitaiSignedUrl in T269): the message when CivitAI asks for a key, or did not accept the one given
 * (401/403, or sent on to its login page), otherwise null.
 */
function civitaiKeyRefusal(status, next, civitaiKey) {
    if (status !== 401 && status !== 403 && !(next && /\/login\b/u.test(next.pathname))) return null;
    return civitaiKey ? 'CivitAI did not accept the CivitAI API key (HTTP ' + status + '); check it, or ' + CIVITAI_KEY_NEEDED.charAt(0).toLowerCase() + CIVITAI_KEY_NEEDED.slice(1) : CIVITAI_KEY_NEEDED;
}

/**
 * v0.8.19.116: the address CivitAI sends a download on to (signed; it needs no key), asked with the key in the
 * Authorization header only. A login page or 401/403 means the key is needed (or not accepted).
 */
async function civitaiSignedUrl(url, { fetchImpl, civitaiKey = '' }) {
    const response = await fetchImpl(url, { method: 'GET', headers: { 'user-agent': USER_AGENT, ...civitaiHeaders(civitaiKey) }, redirect: 'manual', signal: AbortSignal.timeout(30000) });
    try { await response.body?.cancel(); } catch { /* nothing to read */ }
    const location = response.headers.get('location');
    const next = location ? new URL(location, url) : null;
    const refused = civitaiKeyRefusal(response.status, next, civitaiKey);
    if (refused) throw new Error(refused);
    if (response.status >= 300 && response.status < 400 && next) return next.href;
    throw new Error(url + ' answered HTTP ' + response.status + ' instead of sending the download on' + (civitaiKey ? '' : '. ' + CIVITAI_KEY_NEEDED));
}

/** A model from any URL (the user's own choice and license): the file's name from the URL, size from the answer. */
async function downloadUrlModel(url, dir, { fetchImpl = fetch, log = () => {}, fsImpl = fs, download = {} } = {}) {
    let parsed;
    try { parsed = new URL(url); } catch { throw new Error('--model-url must be an http(s) URL'); }
    if (!/^https?:$/u.test(parsed.protocol)) throw new Error('--model-url must be an http(s) URL');
    const name = decodeURIComponent(parsed.pathname.split('/').pop() || '');
    if (!/^[A-Za-z0-9._-]+\.(safetensors|gguf|ckpt|pt|pth|bin)$/u.test(name)) throw new Error('--model-url must end in the model file\'s name (.safetensors, .gguf, .ckpt ...); got "' + name + '"');
    fsImpl.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, name);
    if (fsImpl.existsSync(dest)) { log(name + ' is already here'); return { modelArgs: ['-m', dest], modelName: name.replace(/\.[A-Za-z0-9]+$/u, ''), defaults: null, files: [{ path: dest, downloaded: false }] }; }
    log('Downloading ' + url + ' ...');
    const result = await downloadFile(url, dest, { fetchImpl, fsImpl, ...download, onProgress: progressLogger(log, { name, live: download.live }) });
    log(name + ': ' + formatBytes(result.bytes) + ' (' + result.method + (result.segments > 1 ? ', ' + result.segments + ' segments' : '') + ')');
    return { modelArgs: ['-m', dest], modelName: name.replace(/\.[A-Za-z0-9]+$/u, ''), defaults: null, files: [{ path: dest, downloaded: true }] };
}

// v0.8.15.175: fileSha256 is downloads.js's (one copy); still exported from here for the callers of 173.
/** v0.8.19.77: the size a catalogue model is best at (its area is the most it draws), or null for a model not in the catalogue. */
function catalogBestSize(name) {
    const entry = CATALOG.find((item) => item.id === name);
    return entry && entry.bestSize ? entry.bestSize : null;
}
/** v0.8.19.116: how a catalogue model reads a prompt (PROMPT_STYLES), or null (a model not in the catalogue, or one that reads plain sentences). */
function catalogPromptStyle(name) {
    const entry = CATALOG.find((item) => item.id === name);
    return entry && entry.promptStyle ? entry.promptStyle : null;
}
/** v0.8.19.116: whether a catalogue entry takes a file from CivitAI (the window then offers the CivitAI key and a file at hand). */
function catalogFromCivitai(entry) { return Boolean(entry && entry.files.some((spec) => spec.civitai)); }

module.exports = { HF, CATALOG, catalogEntry, catalogBestSize, catalogPromptStyle, catalogFromCivitai, catalogServerArgs, entryLicenses, licenseLines, hfFile, placeHfFile /* T162 */, downloadCatalogModel, downloadUrlModel, fileSha256, CIVITAI_SITES, CIVITAI_KEY_ENV, PROMPT_STYLES, civitaiFile, civitaiSignedUrl };
