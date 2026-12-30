'use strict';
// v0.8.15.173 (placing a model is scripted, with recommended models): a small catalogue of image models from
// their official Hugging Face repositories, each with its license. Nothing is taken without the user's agreement to that
// license (--accept-license / the window's check box), and nothing is guessed: Hugging Face's API gives each file's size
// and SHA-256, which the download is checked against. Beyond the catalogue, --model-url takes any URL (the license is the
// user's own concern then). Plain JavaScript, English console text only.
// `prediction` ("v" for a v-prediction checkpoint) adds stable-diffusion.cpp's --prediction; `promptStyle` tells the Character how
// this model reads a prompt (image-server.js says it with the model).
const fs = require('node:fs');
const path = require('node:path');
const { fetchJson, downloadFile, formatBytes, progressLogger, fileSha256 } = require('./downloads.js');
const storedFile = require('./stored-file.cjs');

const HF = 'https://huggingface.co';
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
/** v0.8.19.116: the SDXL VAE that works in fp16 (SDXL 1.0's entry and the anime SDXL checkpoint share the one file). */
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

/**
 * Models the catalogue offered before and no setup, list or recommendation takes now. A copy installed before stays in the image
 * server's settings and keeps what the catalogue said of it here: the size it is best at, how it reads a prompt, and the GPU memory
 * it takes (T326; T310's two keep their size).
 * T310 (no model whose license caps revenue or use is offered): FLUX.3 Image Klein (FLUX Kommunity License) and Krea 2 Turbo (Krea 2
 * Community License), which cap the revenue of those who use them commercially; Krea 2 Turbo's copy keeps its content filter.
 * T326 (nothing is taken from CivitAI): the five models whose file came from there.
 */
const WITHDRAWN = Object.freeze({
    'flux-3-image-klein': Object.freeze({ bestSize: '4096x4096' }),
    'krea-2-turbo': Object.freeze({ bestSize: '2048x2048' }),
    'wai-illustrious-sdxl': Object.freeze({ bestSize: '1024x1536', promptStyle: 'danbooru-tags', minVramMiB: 8 * 1024 }),
    'janku-noobai-rouwei': Object.freeze({ bestSize: '1024x1536', promptStyle: 'danbooru-tags', minVramMiB: 8 * 1024 }),
    'nova-anime-xl-il': Object.freeze({ bestSize: '1024x1536', promptStyle: 'danbooru-tags', minVramMiB: 8 * 1024 }),
    'anima-expanded-3.8b': Object.freeze({ bestSize: '1536x1536', promptStyle: 'tags-and-text', minVramMiB: 10 * 1024 }),
    'janima-v1': Object.freeze({ bestSize: '1536x1536', promptStyle: 'tags-and-text', minVramMiB: 6 * 1024 }),
});

function catalogEntry(id) {
    return CATALOG.find((entry) => entry.id === id) || null;
}

/** Every license an entry's download is under. The one list of the command line and the window. */
function entryLicenses(entry) {
    return [...entry.licenses];
}

/** The lines that show a catalogue entry's licenses (the user agrees to them before anything is downloaded). */
function licenseLines(entry) {
    return [
        'The model "' + entry.id + '" is distributed under:',
        ...entryLicenses(entry).map((license) => '  - ' + license.name + ' (' + license.applies + '): ' + license.url),
        'Read them. Downloading means you agree to them (--accept-license, or the check box in the window).',
    ];
}

/**
 * T329: another place that hands out the same AI model files (the address a user gave: YAORI_MODEL_SOURCE, set by the window for
 * the setups it runs). A file is taken from it only when it is the one of the list Yaori shipped with (model-files.json: each
 * file's size and SHA-256, as Hugging Face published them when this version was made): the place's own word of a file is not asked.
 * Programs are never taken from it. Without it everything is as Hugging Face publishes it now, whatever the list says.
 */
const SOURCE_ENV = 'YAORI_MODEL_SOURCE';
const FILES_LIST = path.join(__dirname, 'model-files.json');
/** The address of another place as it is used (https, as every place the setups take from; no query, no slash at its end); an Error for anything else. */
function sourceOf(text) {
    let url;
    try { url = new URL(String(text).trim()); } catch { throw new Error('The address of another source must be an https URL.'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('The address of another source must be an https URL without a name, a password or a query.');
    return url.origin + url.pathname.replace(/\/+$/u, '');
}
/** The other place the setups of this process take AI model files from (null: none, Hugging Face). */
function otherSource(env = process.env) { return env[SOURCE_ENV] ? sourceOf(env[SOURCE_ENV]) : null; }
/** The files Yaori shipped with: { '<repository>/<file>': { size, sha256 } }. */
function shippedFiles(file = FILES_LIST, readFile) {
    const data = storedFile.requiredStoredObject(file, readFile);
    if (data.version !== 1 || !data.files || typeof data.files !== 'object') throw new Error(file + ' is not a list of files of version 1.');
    return data.files;
}
/** The shipped list read once by this process (R16: a setup asks it for each of its files; it does not change while Yaori runs). */
let shippedRead = null;
function shippedOnce() { shippedRead = shippedRead || shippedFiles(); return shippedRead; }
/** Where a file is at a place that hands out Hugging Face's files (Hugging Face itself: HF, or another): the path Hugging Face gives it. The one copy of that rule (R13). */
function sourceUrl(source, repo, file) { return source + '/' + repo + '/resolve/main/' + file.split('/').map(encodeURIComponent).join('/'); }
/** A file as another place hands it out: its address there, the shipped size and SHA-256; an Error for a file the list has not. */
function sourceFile(source, repo, file, files = shippedOnce()) {
    const shipped = files[repo + '/' + file];
    if (!shipped) throw new Error(repo + '/' + file + ' is not in the list of files this version of Yaori can check (model-files.json), so it is taken from ' + HF + ' only, not from ' + source + '.');
    return { url: sourceUrl(source, repo, file), size: shipped.size, sha256: shipped.sha256, other: true };
}

/** Hugging Face's listing of a repository: each file's size and SHA-256 (from Git LFS). T329: with another source, the shipped list's (sourceFile). */
async function hfFile(repo, file, { fetchImpl = fetch, source = otherSource() } = {}) {
    if (source) return sourceFile(source, repo, file);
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
 * (a file with no published size is told by its SHA-256 alone). `sha256`: the file's SHA-256 when the caller compares it again (sha256Once).
 */
async function wholeFile(dest, published, { fsImpl, verifyExisting, sha256 = () => fileSha256(dest, fsImpl) }) {
    try {
        const stat = fsImpl.statSync(dest);
        if (published.size === null) return Boolean(published.sha256) && await sha256() === published.sha256;
        if (stat.size !== published.size) return false;
        return !verifyExisting || !published.sha256 || await sha256() === published.sha256;
    } catch { return false; }
}
/** T329 (R16): the SHA-256 of `file`, read from the disk once however many comparisons of one operation ask for it (a model file is many GB). */
function sha256Once(file, fsImpl = fs) {
    let read = null;
    return () => { if (!read) read = fileSha256(file, fsImpl); return read; };
}

/**
 * Downloads a catalogue entry's files into `dir` (a file already there with the published size and SHA-256 is kept).
 * Resolves to { modelArgs, modelName, defaults, serverArgs, files: [{ path, downloaded }] }.
 */
async function downloadCatalogModel(entry, dir, { fetchImpl = fetch, log = () => {}, fsImpl = fs, verifyExisting = true, download = {} } = {}) {
    fsImpl.mkdirSync(dir, { recursive: true });
    const how = { fetchImpl, log, fsImpl, verifyExisting, download };
    const modelArgs = [], files = [];
    for (const spec of entry.files) {
        const placed = await placeHfFile(spec, dir, how);
        modelArgs.push(spec.argName, placed.dest);
        files.push({ path: placed.dest, downloaded: placed.downloaded });
    }
    return { modelArgs, modelName: entry.id, defaults: { ...entry.defaults }, serverArgs: catalogServerArgs(entry), files };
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
    const sha256 = sha256Once(dest, fsImpl);
    let keep = await wholeFile(dest, published, { ...how, sha256 });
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
        const result = await keepingOwn(spec, dest, how, sha256, () => fromItsPlace(published, () => downloadFile(published.url, dest, { fetchImpl, expectedSize: published.size, sha256: published.sha256, fsImpl, ...download, onProgress: progressLogger(log, { name: spec.saveAs, live: download.live }) })));
        log(spec.saveAs + ': ' + formatBytes(result.bytes) + (published.sha256 ? ', SHA-256 checked' : '') + (result.resumed ? ' (continued an earlier download)' : '') + ' (' + result.method + (result.segments > 1 ? ', ' + result.segments + ' segments' : '') + ')');
    }
    return { dest, downloaded: !keep };
}

/**
 * T329: `download` (of the published file to `dest`) with a file at `dest` that is not the published one (changed here, or an
 * earlier one) kept beside: never written over, the log says under which name once the published one is here. A download that
 * fails puts it back under its name, so that what worked before goes on working. `sha256`: the file's, as already compared (sha256Once).
 */
async function keepingOwn(spec, dest, { fsImpl, log, shippedFiles }, sha256, download) {
    const beside = fsImpl.existsSync(dest) && !(await shippedHere(spec, dest, fsImpl, shippedFiles, sha256)) ? keptBeside(dest, fsImpl) : null;
    let result;
    try { result = await download(); }
    catch (error) {
        if (beside && !fsImpl.existsSync(dest)) fsImpl.renameSync(beside, dest);
        throw error;
    }
    if (beside) log(spec.saveAs + ' here was not the published file (changed on this device, or an earlier one). ' + keptSaid(path.basename(beside)));
    return result;
}
/**
 * T329: whether the file at `here` is one Hugging Face published for `spec` as far as Yaori can tell: the shipped list's file of that
 * name (model-files.json), by its SHA-256. Such a file is replaced by a newer one without a trace; any other (changed on this
 * device, or published before the list was made: not told apart, so kept) stays beside.
 */
async function shippedHere(spec, here, fsImpl = fs, files = shippedOnce(), sha256 = () => fileSha256(here, fsImpl)) {
    const shipped = files[spec.repo + '/' + spec.file];
    return Boolean(shipped) && fsImpl.statSync(here).size === shipped.size && await sha256() === shipped.sha256;
}
/** T329: the file at `from` moved beside `dest` ("<dest>.replaced", then ".replaced-2" ...), so that nothing writes over it: where it is now. */
function keptBeside(dest, fsImpl = fs, from = dest) {
    let beside = dest + REPLACED;
    for (let n = 2; fsImpl.existsSync(beside); n++) beside = dest + REPLACED + '-' + n;
    fsImpl.renameSync(from, beside);
    return beside;
}
const REPLACED = '.replaced';
/** Whether a file's name is one keptBeside gave ("<name>.replaced", "<name>.replaced-2" ...). */
const isKept = (name) => /^(-\d+)?$/u.test(name.slice(name.lastIndexOf(REPLACED) + REPLACED.length)) && name.includes(REPLACED);
/** T329: the log's words of a file kept beside, and the names read back from a setup's lines (the window says them under the step: ui-backend.js). */
const keptSaid = (name) => 'It was kept as ' + name + '; the published one is downloaded.';
const keptNames = (lines) => lines.flatMap((line) => { const found = /It was kept as (.+?); the published one is downloaded\./u.exec(String(line)); return found ? [found[1]] : []; });
/**
 * T329: a download from another source (sourceFile: `other`) that is not the shipped list's file (its size or SHA-256; downloads.js
 * removed it): said as what it is, a file that is not Hugging Face's, with what a user of a model of their own does. Any other failure as it is.
 */
async function fromItsPlace(published, download) {
    try { return await download(); }
    catch (error) {
        if (!published.other || !/bytes; \d+ were expected|is not the published/u.test(String(error && error.message))) throw error;
        throw new Error(published.url + ': ' + NOT_THE_LISTED_FILE + ' It is not used. A model changed by you is set up as a model of your own (an image model: its file or URL; a speech or Embedding model: the URL of your own server), not as this one.');
    }
}
const NOT_THE_LISTED_FILE = 'the file at the other source is not the one Hugging Face publishes (its size or SHA-256 differs from Yaori\'s list).';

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
/** What the catalogue says of a model by its name: its entry, else what is kept of one offered before (WITHDRAWN), else null. */
function knownModel(name) { return catalogEntry(name) || (Object.hasOwn(WITHDRAWN, name) ? WITHDRAWN[name] : null); }
/** v0.8.19.77: the size a catalogue model is best at (its area is the most it draws), or null for a model not in the catalogue. */
function catalogBestSize(name) {
    const known = knownModel(name);
    return known && known.bestSize ? known.bestSize : null;
}
/** v0.8.19.116: how a catalogue model reads a prompt (PROMPT_STYLES), or null (a model not in the catalogue, or one that reads plain sentences). */
function catalogPromptStyle(name) {
    const known = knownModel(name);
    return known && known.promptStyle ? known.promptStyle : null;
}
/** T309, T326: the GPU memory a catalogue model takes (MiB), or null (a model not in the catalogue, or one whose memory is not kept). */
function catalogNeedMiB(name) {
    const known = knownModel(name);
    return known && Number.isFinite(known.minVramMiB) ? known.minVramMiB : null;
}

module.exports = { NOT_THE_LISTED_FILE /* T329 */, shippedOnce /* T329 */, keptNames /* T329 */, keptBeside /* T329 */, isKept /* T329 */, shippedHere /* T329 */, sha256Once /* T329 */, SOURCE_ENV /* T329 */, sourceOf /* T329 */, otherSource /* T329 */, shippedFiles /* T329 */, sourceUrl /* T329 */, sourceFile /* T329 */, HF, CATALOG, catalogEntry, catalogBestSize, catalogPromptStyle, catalogNeedMiB, catalogServerArgs, entryLicenses, licenseLines, hfFile, wholeFile /* T311: the updates' check */, placeHfFile /* T162 */, downloadCatalogModel, downloadUrlModel, fileSha256, PROMPT_STYLES };
