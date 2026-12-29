<script lang="ts">
  import type { Editor } from '@tiptap/core';
  import { onMount } from 'svelte';
  import GripVertical from '@lucide/svelte/icons/grip-vertical';
  import { DragHandlePlugin } from '../extensions/drag-handle';
  import { Button } from '$src/base/button';
  import type { Node } from '@tiptap/pm/model';
  import * as DropdownMenu from '$src/base/dropdown-menu';
  import RemoveFormatting from '@lucide/svelte/icons/remove-formatting';
  import Duplicate from '@lucide/svelte/icons/copy';
  import Clipboard from '@lucide/svelte/icons/clipboard';
  import Delete from '@lucide/svelte/icons/trash-2';
  import Repeat2 from '@lucide/svelte/icons/repeat-2';
  import Plus from '@lucide/svelte/icons/plus';
  import { NodeSelection } from '@tiptap/pm/state';
  import commands from '../commands/toolbar-commands';

  interface Props {
    editor: Editor;
  }

  const { editor }: Props = $props();

  let currentNode: Node | null = $state(null);
  let currentNodePos: number = $state(-1);
  let open = $state(false);
  const turnIntoCommand = Object.values(commands)
    .flat()
    .filter((c) => c.turnInto !== undefined);

  /** El título del menú: el nombre interno del bloque está en inglés. */
  const NOMBRES: Record<string, string> = {
    paragraph: 'Párrafo',
    heading: 'Título',
    bulletList: 'Lista',
    orderedList: 'Lista numerada',
    taskList: 'Lista de tareas',
    listItem: 'Ítem de la lista',
    taskItem: 'Tarea',
    blockquote: 'Cita',
    codeBlock: 'Código',
    table: 'Tabla',
    image: 'Imagen',
    video: 'Video',
    audio: 'Audio',
    iframe: 'Contenido insertado',
    horizontalRule: 'Línea divisoria'
  };

  const pluginKey = 'globalDragHandle';

  onMount(() => {
    const plugin = DragHandlePlugin({
      pluginKey: pluginKey,
      dragHandleWidth: 20,
      // 1000 hacía que toda la ventana fuese "borde": la página se iba para
      // arriba en cualquier posición del mouse y nunca bajaba. El plugin igual
      // lo acota, pero el valor honesto va acá.
      scrollTreshold: 120,
      dragHandleSelector: '.drag-handle',
      excludedTags: ['pre', 'code', 'table p'],
      customNodes: [],
      onMouseMove: onMouseMove
    });
    editor.registerPlugin(plugin);
    return () => editor.unregisterPlugin(pluginKey);
  });

  const onMouseMove = (data: { node: Node; pos: number }) => {
    if (data.node) currentNode = data.node;
    currentNodePos = data.pos;
  };

  const handleRemoveFormatting = () => {
    const chain = editor.chain();
    chain.setNodeSelection(currentNodePos).unsetAllMarks();
    chain.setParagraph();
    chain.run();
  };

  const handleDuplicate = () => {
    editor.commands.setNodeSelection(currentNodePos);
    const selectedNode = editor.state.selection.$anchor.node(1) || (editor.state.selection as NodeSelection).node;
    editor
      .chain()
      .setMeta('hideDragHandle', true)
      .insertContentAt(currentNodePos + (currentNode?.nodeSize || 0), selectedNode.toJSON())
      .run();
  };

  const handleCopyToClipboard = () => {
    editor.chain().setMeta('hideDragHandle', true).setNodeSelection(currentNodePos).run();
    /**
     * !FIXME: document.execCommand is deprecated, use navigator.clipboard.writeText instead
     */
    document.execCommand('copy');
  };

  const handleDelete = () => {
    editor.chain().setMeta('hideDragHandle', true).setNodeSelection(currentNodePos).deleteSelection().run();
  };

  const handleAddNodeNext = () => {
    if (currentNodePos === -1) return;
    const currentNodeSize = currentNode?.nodeSize || 0;
    const insertPos = currentNodePos + currentNodeSize;
    const currentNodeIsEmptyParagraph = currentNode?.type.name === 'paragraph' && currentNode?.content?.size === 0;
    const focusPos = currentNodeIsEmptyParagraph ? currentNodePos + 2 : insertPos + 2;
    editor
      .chain()
      .command(({ dispatch, tr, state }) => {
        if (dispatch) {
          if (currentNodeIsEmptyParagraph) {
            tr.insertText('/', currentNodePos, currentNodePos + 1);
          } else {
            tr.insert(insertPos, state.schema.nodes.paragraph.create(null, [state.schema.text('/')]));
          }

          return dispatch(tr);
        }

        return true;
      })
      .focus(focusPos)
      .run();
  };
</script>

<div class="drag-handle">
  <Button variant="ghost" class="!ui:size-6 ui:rounded-sm ui:p-0" onclick={() => (open = true)}>
    <GripVertical />
  </Button>
  <DropdownMenu.Root bind:open>
    <DropdownMenu.Trigger class="sr-only">
      <span>Opciones del bloque</span>
    </DropdownMenu.Trigger>
    <DropdownMenu.Content>
      <DropdownMenu.Group>
        <DropdownMenu.GroupHeading class="ui:text-muted-foreground ui:capitalize">
          {NOMBRES[currentNode?.type.name ?? ''] ?? 'Bloque'}
        </DropdownMenu.GroupHeading>
        <DropdownMenu.Sub>
          <DropdownMenu.SubTrigger openDelay={300}>
            <Repeat2 />
            Convertir en
          </DropdownMenu.SubTrigger>
          <DropdownMenu.SubContent class="ui:max-h-96 ui:overflow-auto ui:duration-300">
            {#each turnIntoCommand as command (command)}
              {@const Icon = command.icon}
              <DropdownMenu.Item
                onclick={() => {
                  if (currentNode && currentNodePos) command.turnInto?.(editor, currentNodePos);
                }}
              >
                <Icon />
                <span>{command.tooltip}</span>
                <DropdownMenu.Shortcut class="ui:bg-background ui:rounded ui:border ui:p-0.5"
                  >{command.shortCut}</DropdownMenu.Shortcut
                >
              </DropdownMenu.Item>
            {/each}
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>
      </DropdownMenu.Group>
      <DropdownMenu.Separator />
      <DropdownMenu.Item onclick={handleAddNodeNext}>
        <Plus />
        Agregar un bloque
      </DropdownMenu.Item>
      <DropdownMenu.Item onclick={handleRemoveFormatting}>
        <RemoveFormatting />
        Quitar el formato
      </DropdownMenu.Item>
      <DropdownMenu.Separator />
      <DropdownMenu.Item onclick={handleDuplicate}>
        <Duplicate />
        Duplicar el bloque
      </DropdownMenu.Item>
      <DropdownMenu.Item onclick={handleCopyToClipboard}>
        <Clipboard />
        Copiar
      </DropdownMenu.Item>
      <DropdownMenu.Separator />
      <DropdownMenu.Item onclick={handleDelete}>
        <Delete class="ui:text-destructive" />
        Eliminar el bloque
      </DropdownMenu.Item>
    </DropdownMenu.Content>
  </DropdownMenu.Root>
</div>
