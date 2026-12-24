import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Dropdown } from "./dropdown";

it("muestra el disparador sin crear las acciones de un menú cerrado", () => {
  const renderPanel = vi.fn(() => <button>Editar tarea</button>);
  const html = renderToStaticMarkup(
    <Dropdown renderPanel={renderPanel}>
      <summary>Acciones</summary>
    </Dropdown>,
  );

  expect(html).toContain("<summary>Acciones</summary>");
  expect(renderPanel).not.toHaveBeenCalled();
});

it("conserva el contenido de los menús que se pasan como hijos", () => {
  const html = renderToStaticMarkup(
    <Dropdown>
      <summary>Opciones</summary>
      <button>Ordenar</button>
    </Dropdown>,
  );

  expect(html).toContain("<button>Ordenar</button>");
});
