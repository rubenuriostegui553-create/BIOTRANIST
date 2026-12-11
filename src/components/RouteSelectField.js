// Componente selector de ruta con agrupación por color.
// Muestra un modal para elegir ruta y un punto de color por ruta/grupo.

import React, { useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Check } from "lucide-react-native";
import { COLORES_UNIDAD } from "../config/Config";

const IconoCheck = ({ size = 14, color = "#00C853" }) => <Check size={size} color={color} />;

export const COLORES_HEX = {
  Azul: "#3B82F6",
  Verde: "#22C55E",
  Rojo: "#EF4444",
  Amarillo: "#FACC15",
  Naranja: "#FB923C",
  Dorado: "#D6AD36",
  Cafe: "#8B5E3C",
  Blanco: "#F8FAFC",
  Gris: "#6B7280",
};

export default function RouteSelectField({ label, valueId, options, onChange, styles, colores = [], icon: Icon }) {
  const [abierto, setAbierto] = useState(false);
  const actual = (options || []).find((opcion) => opcion.id === valueId);

  const getColorHex = (colorName) => {
    if (!colorName) return "#9CA3AF";
    const raw = String(colorName).trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return raw;
    const key = raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
    const fromProp = (colores || []).find((c) => {
      const n = String(c?.nombre || c?.id || '').trim();
      return n.toLowerCase() === raw.toLowerCase();
    });
    if (fromProp?.hex && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(fromProp.hex).trim())) {
      return String(fromProp.hex).trim();
    }
    return COLORES_HEX[key] || "#9CA3AF";
  };

  const orden = colores.length > 0 ? colores.map((c) => c.nombre) : COLORES_UNIDAD.map((c) => c.id);

  const agruparPorColor = () => {
    const grupos = {};
    (options || []).forEach((opcion) => {
      const colorRaw = (opcion.color || "General").trim();
      const color = colorRaw.charAt(0).toUpperCase() + colorRaw.slice(1).toLowerCase();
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
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 4 }}>
        {Icon && <Icon size={12} color="#D6AD36" />}
        <Text style={[styles.label, { marginBottom: 0 }]}>{label}</Text>
      </View>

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
                { backgroundColor: getColorHex(actual.color) },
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
                          { backgroundColor: getColorHex(item.color) },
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
                    {seleccionada && <IconoCheck size={14} color="#00C853" />}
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
