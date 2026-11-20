import React, { useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { COLORES_UNIDAD } from "./Config";

export const COLORES_HEX = {
  Azul: "#3B82F6",
  Verde: "#22C55E",
  Rojo: "#EF4444",
  Amarillo: "#FACC15",
  Naranja: "#FB923C",
  Dorado: "#D4AF37",
  Cafe: "#8B5E3C",
  Blanco: "#F8FAFC",
};

export default function RouteSelectField({ label, valueId, options, onChange, styles, colores = [] }) {
  const [abierto, setAbierto] = useState(false);
  const actual = (options || []).find((opcion) => opcion.id === valueId);

  const hexMap = {};
  colores.forEach((c) => {
    if (c?.nombre) hexMap[c.nombre] = c.hex || COLORES_HEX[c.nombre] || "#9CA3AF";
  });
  // Fallback a COLORES_HEX para colores legacy
  Object.keys(COLORES_HEX).forEach((k) => {
    if (!hexMap[k]) hexMap[k] = COLORES_HEX[k];
  });

  const orden = colores.length > 0 ? colores.map((c) => c.nombre) : COLORES_UNIDAD.map((c) => c.id);

  const agruparPorColor = () => {
    const grupos = {};
    (options || []).forEach((opcion) => {
      const color = opcion.color || "General";
      if (!grupos[color]) grupos[color] = [];
      grupos[color].push(opcion);
    });

    const lista = [];

    orden.forEach((color) => {
      if (grupos[color] && grupos[color].length > 0) {
        lista.push({ tipo: "header", color });
        grupos[color].forEach((ruta) => lista.push({ tipo: "item", ...ruta }));
      }
    });

    Object.keys(grupos).forEach((color) => {
      if (!orden.includes(color) && grupos[color].length > 0) {
        lista.push({ tipo: "header", color });
        grupos[color].forEach((ruta) => lista.push({ tipo: "item", ...ruta }));
      }
    });

    return lista;
  };

  const agrupadas = agruparPorColor();

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>

      <TouchableOpacity
        style={styles.selectMock}
        onPress={() => setAbierto(true)}
        activeOpacity={0.8}
      >
        <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
          {actual?.color && (
            <View
              style={[
                styles.colorDot,
                { backgroundColor: hexMap[actual.color] || "#9CA3AF" },
              ]}
            />
          )}
          <Text style={styles.selectText} numberOfLines={1}>
            {actual?.nombre ?? "Seleccionar"}
          </Text>
        </View>
        <Text style={styles.selectIcon}>▾</Text>
      </TouchableOpacity>

      <Modal
        visible={abierto}
        transparent
        animationType="fade"
        onRequestClose={() => setAbierto(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setAbierto(false)}
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{label}</Text>

            <ScrollView
              style={styles.modalList}
              showsVerticalScrollIndicator={false}
            >
              {agrupadas.map((item, index) => {
                if (item.tipo === "header") {
                  return (
                    <View key={`header-${item.color}-${index}`} style={styles.routeGroupHeader}>
                      <View
                        style={[
                          styles.colorDotLarge,
                          { backgroundColor: hexMap[item.color] || "#9CA3AF" },
                        ]}
                      />
                      <Text style={styles.routeGroupHeaderText}>{item.color}</Text>
                    </View>
                  );
                }

                const seleccionada = item.id === valueId;

                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.routeItem,
                      seleccionada && styles.modalOptionActive,
                    ]}
                    onPress={() => {
                      onChange(item.id);
                      setAbierto(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.routeItemText,
                        seleccionada && styles.modalOptionTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {item.nombre}
                    </Text>
                    {seleccionada && <Text style={styles.modalCheck}>✓</Text>}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <TouchableOpacity
              style={styles.modalClose}
              onPress={() => setAbierto(false)}
            >
              <Text style={styles.modalCloseText}>Cerrar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}
