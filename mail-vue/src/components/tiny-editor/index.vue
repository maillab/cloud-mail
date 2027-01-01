<template>
  <div class="editor-box" :class="showLoading ? 'editor-box-loading' : ''">
    <loading class="loading" v-if="showLoading"/>
    <textarea v-else :aria-label="t('compose')" :id="editorId" ref="editorRef"></textarea>
  </div>
</template>

<script setup lang="ts">
import type { Editor } from '../../../public/tinymce/tinymce'
import {ref, onMounted, onBeforeUnmount, watch, nextTick, shallowRef, computed} from 'vue';
import loading from "@/components/loading/index.vue";
import {useI18n} from 'vue-i18n'
import {useUiStore} from '@/store/ui'
import {useSettingStore} from '@/store/setting'

defineExpose({
  clearEditor,
  focus,
  getContent
})

const props = defineProps({
  defValue: {
    type: String,
    default: ''
  },
  editorId: {
    type: String,
    default: () => `editor-${Date.now()}`
  }
});


const {locale, t} = useI18n()
const emit = defineEmits(['change','focus']);
const editor = shallowRef<Editor | null>(null);
const isInitialized = ref(false);
const editorRef = ref<HTMLTextAreaElement | null>(null);
const showLoading = ref(false);
const uiStore = useUiStore();
const settingStore = useSettingStore();
// Keep the live draft across editor recreation (theme / language changes).
let editorContent = props.defValue;

onMounted(() => {
  initTinyMCE();
});

onBeforeUnmount(() => {
  destroyEditor();
});

watch(() => props.defValue, (newValue) => {
  editorContent = newValue;
  if (editor.value && isInitialized.value && editor.value.getContent() !== newValue) {
    editor.value.setContent(newValue);
  }
});

watch(() => [uiStore.dark, settingStore.lang], () => {
  if (editor.value && isInitialized.value) {
    editorContent = editor.value.getContent();
  }
  destroyEditor();
  if (window.tinymce) initEditor();
});

const language = computed(() => {
  if (locale.value === 'zh') {
    return 'zh_CN'
  }

  return 'en'
})

function clearEditor() {
  editorContent = '';
  if (editor.value) {
    editor.value.setContent('');
  }
}

function initTinyMCE() {
  if (window.tinymce) {
    initEditor();
  } else {
    showLoading.value = true;
    const script = document.createElement('script');
    script.src = '/tinymce/tinymce.min.js';
    script.onload = () => initEditor();
    document.head.appendChild(script);
    showLoading.value = false;
  }
}

function initEditor() {
  const editorPalette = getComputedStyle(document.documentElement)
  window.tinymce?.init({
    selector: `#${props.editorId}`,
    statusbar: false,
    iframe_aria_text: t('compose'),
    height: "100%",
    auto_focus: true,
    //relative_urls: false,  //阻止 img标签域名和网站域名相同 自动把链接转换相对路径
    //remove_script_host: false, // 阻止删除 URL 中的域名
    forced_root_block: 'div',
    skin: `${uiStore.dark ? 'oxide-dark' : 'oxide'}`,
    content_css: `/tinymce/css/index.css,${uiStore.dark ? 'dark' : 'default'}`,
    content_style: `:root {
         --scrollbar-track-color: ${editorPalette.getPropertyValue('--mail-surface').trim()};
         --scrollbar-thumb-color: ${editorPalette.getPropertyValue('--mail-muted').trim()};
    } body { margin: 16px 4px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; font-size: 14px; line-height: 1.8; color: ${editorPalette.getPropertyValue('--mail-ink').trim()}; background: ${editorPalette.getPropertyValue('--mail-surface').trim()}; }`,
    plugins: 'link image advlist lists  emoticons fullscreen  table preview code',
    toolbar: 'bold italic fontsize | forecolor backcolor | alignleft aligncenter alignright alignjustify | bullist numlist outdent indent | link image emoticons | table code preview fullscreen',
    toolbar_mode: 'sliding',
    font_size_formats: '8px 10px 12px 14px 16px 18px 24px 36px',
    emoticons_search: false,
    language: language.value,
    language_load: true,
    menubar: false,
    license_key: 'gpl',
    noneditable_class: 'mceNonEditable',
    setup: (ed) => {
      editor.value = ed;
      ed.on('init', () => {
        if (editor.value !== ed) return;
        ed.setContent(editorContent);
        isInitialized.value = true;
      });
      ed.on('input change', () => {
        const content = ed.getContent();
        editorContent = content;
        const text = ed.getContent({format: 'text'});
        emit('change', content, text);
      });
      ed.on('focus', () => {
        emit('focus', focus);
      })
    },
    autofocus: true,
    branding: false,
    file_picker_types: 'image',
    image_dimensions: false,
    image_description: false,
    link_title: false,
    dialog_type: 'none',
    file_picker_callback: (callback, value, meta) => {
      const input = document.createElement('input');
      input.setAttribute('type', 'file');
      input.setAttribute('accept', 'image/*');

      input.addEventListener('change', () => {
        const file = input.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const id = 'blobid' + (new Date()).getTime();
          const blobCache = editor.value?.editorUpload.blobCache;
          if (!blobCache || typeof reader.result !== "string") return;
          const base64 = reader.result.split(',')[1];
          const blobInfo = blobCache.create(id, file, base64);
          blobCache.add(blobInfo);

          callback(blobInfo.blobUri(), {title: file.name});
        }
        reader.readAsDataURL(file);
      });

      input.click();
    }
  });
}

function focus() {
  nextTick(() => {
    // 编辑器还没完成初始化时调用 focus 会触发 TinyMCE 内部异常；它本身有 autofocus
    if (!editor.value || !isInitialized.value) return
    try {
      editor.value.focus()
    } catch (error) {
      console.warn('editor focus skipped', error)
    }
  })
}

function getContent() {
  return editor.value && isInitialized.value ? editor.value.getContent() : editorContent
}


function destroyEditor() {
  isInitialized.value = false;
  if (editor.value) {
    editor.value.destroy();
    editor.value = null;
  }
}
</script>

<style lang="scss" scoped>
.editor-box { height: 100%; min-height: 0; width: 100%; padding-top: 12px; overflow: hidden; }
.editor-box-loading { display: grid; place-items: center; min-height: 120px; }
.loading { margin: auto; }
:deep(.tox.tox-tinymce) { border: 0; border-radius: 0; font-family: inherit; }
:deep(.tox.tox-tinymce .tox-editor-header) { box-shadow: none; border-bottom: 1px solid var(--mail-border); background: var(--mail-surface); padding: 4px 0 8px; }
:deep(.tox.tox-tinymce .tox-toolbar), :deep(.tox.tox-tinymce .tox-toolbar__primary), :deep(.tox.tox-tinymce .tox-toolbar-overlord), :deep(.tox.tox-tinymce .tox-toolbar__overflow) { background: var(--mail-surface); background-image: none; }
:deep(.tox .tox-toolbar__group) { border-color: var(--mail-border); padding: 0 4px; margin: 0; }
:deep(.tox.tox-tinymce .tox-tbtn) { margin: 1px; border-radius: 6px; color: var(--mail-muted); background: transparent; }
:deep(.tox.tox-tinymce .tox-tbtn:hover), :deep(.tox.tox-tinymce .tox-tbtn:focus) { background: var(--mail-hover); color: var(--mail-accent); }
:deep(.tox.tox-tinymce .tox-tbtn--enabled), :deep(.tox.tox-tinymce .tox-tbtn--enabled:hover), :deep(.tox.tox-tinymce .tox-tbtn--active) { background: var(--mail-accent-soft); color: var(--mail-accent); }
:deep(.tox.tox-tinymce .tox-split-button) { border-color: transparent; }
:deep(.tox.tox-tinymce .tox-split-button:hover) { background: var(--mail-hover); }
:deep(.tox.tox-tinymce .tox-tbtn:focus::after) { border-color: var(--mail-accent); }
:deep(.tox.tox-tinymce .tox-tbtn--disabled), :deep(.tox.tox-tinymce .tox-tbtn--disabled:hover) { background: transparent; opacity: .5; }
:deep(.tox .tox-tbtn svg) { fill: currentColor; }
:deep(.tox-tbtn.tox-tbtn--select.tox-tbtn--bespoke) { width: 76px; }
:deep(.tox .tox-edit-area::before) { display: none; }
:deep(.tox.tox-tinymce.tox-fullscreen) { padding: 16px; background: var(--mail-surface); }
@media (max-width: 767px) { :deep(.tox.tox-tinymce.tox-fullscreen) { padding: 8px; } }
</style>
