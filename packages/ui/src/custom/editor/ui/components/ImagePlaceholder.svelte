<script lang="ts">
  import MediaPlaceHolder from '../../components/MediaPlaceHolder.svelte';
  import type { NodeViewProps } from '@tiptap/core';

  const { editor }: NodeViewProps = $props();
  import Image from '@lucide/svelte/icons/image';
  import { buttonVariants } from '$src/base/button';

  function handleClick() {
    const imageUrl = prompt('Pegá la dirección de la imagen');
    if (imageUrl) {
      editor.chain().focus().setImage({ src: imageUrl }).run();
    }
  }
</script>

<MediaPlaceHolder
  class={buttonVariants({ variant: 'secondary', class: 'my-2 w-full justify-start p-6' })}
  icon={Image}
  title="Insertar una imagen"
  onClick={handleClick}
/>
