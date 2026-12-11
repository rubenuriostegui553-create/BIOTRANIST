// Parche DOM para web (Expo/React Native Web).
// Ajusta comportamientos del DOM en navegador para evitar errores/avisos de compatibilidad.
// No modifica la lógica de negocio de la app.

// Mitigates React 19 + react-native-web removeChild/insertBefore crashes when
// external DOM mutations (browser extensions, translation, or portal timing)
// leave a node in an unexpected parent. Only applies on web.
if (typeof document !== "undefined" && typeof Node !== "undefined") {
  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function patchedRemoveChild(child) {
    if (child && child.parentNode !== this) {
      console.warn("[web-dom-patch] removeChild skipped: node is not a child", child, this);
      return child;
    }
    return originalRemoveChild.call(this, child);
  };

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function patchedInsertBefore(newNode, referenceNode) {
    if (referenceNode && referenceNode.parentNode !== this) {
      console.warn("[web-dom-patch] insertBefore skipped: reference node is not a child", referenceNode, this);
      return newNode;
    }
    return originalInsertBefore.call(this, newNode, referenceNode);
  };
}
