# Green Eyes

**A general-purpose platform for data streaming, visualization, and runtime introspection.**

Green Eyes (GE) is a data-agnostic, push-based telemetry server and browser-native visualization environment. It aims to simplify and generalize the generation, transmission, transformation, and visualization of real-time and static data across programming environments and technical disciplines.

GE makes few assumptions about what your data represents, where it comes from, or what you intend to do with it.

[Live Demo](https://greeneyes.dev/menu)

**Development status:** `v0.1.0-prealpha`

## Motivation

Developers working on complex systems frequently need to inspect data that conventional debugging tools cannot adequately represent.

Understanding the behavior of a simulation, spatial index, machine learning model, distributed system, or custom algorithm often requires building specialized visualization and instrumentation tools. These tools tend to be tightly coupled to the systems they were built to inspect, making them difficult to reuse.

Green Eyes aims to provide a common infrastructure for this kind of work.

Rather than providing a collection of domain-specific integrations, GE provides general-purpose primitives for publishing, processing, and visualizing arbitrary data.

## Core Features

- **Real-time telemetry:** Publish data from external programs and inspect it remotely through a web browser.
- **Data-agnostic architecture:** Work with arbitrary data streams without committing to a particular technical domain.
- **Programmable transformations:** Process and combine data streams using the Green Eyes Expression Language (GEEL).
- **Interactive visualizations:** Construct configurable workspaces containing independently managed visualization windows.
- **Client-side data processing:** Perform transformations, spatial queries, caching, and visualization within the browser.
- **Remote-first operation:** Access instrumented systems without requiring a locally installed visualization application.

## Architecture

Green Eyes consists of three principal components:

| Component | Responsibility |
|---|---|
| Publisher | Generates and transmits telemetry from external programs. |
| Server | Mediates communication between publishers and subscribers and serves the web application. |
| Web Client | Subscribes to, processes, transforms, and visualizes telemetry. |

Data is published to channels, distributed to interested subscribers, processed through GEEL expressions, and presented through visualization components.

```text
External Programs
        │
        ▼
    Publishers
        │
        ▼
 Green Eyes Server
        │
        │ WebSocket
        ▼
     Channels
        │
        ▼
   GEEL Runtime
        │
        ▼
      Oriels
```

### Green Eyes Expression Language (GEEL)

GEEL is a domain-specific expression language designed for transforming and composing data streams.

Rather than requiring publishers to generate data specifically formatted for individual visualizations, GEEL allows transformations to be defined within the visualization environment.

This separates data generation from data presentation and allows the same underlying data to be inspected in multiple ways without modifying the instrumented program.

### Oriels

An Oriel is a self-contained visualization viewport within a Green Eyes workspace.

Oriels can subscribe to channels, evaluate GEEL expressions, and present their resulting data through different visualization types.

They can be created, repositioned, resized, and configured interactively.

### Client-Side Data Infrastructure

Green Eyes employs client-side data processing infrastructure designed to support interactive exploration of continuously arriving data.

This includes:

- Worker-based concurrent processing.
- Spatial indexing using KD-trees.
- Data caching and windowed queries.
- Downsampling and aggregation.
- Incremental data processing.
- Interactive panning and zooming.

## Applications

Green Eyes is intended to support a wide range of technical applications, including:

- Algorithm development and introspection.
- Scientific computing and simulation.
- Machine learning experimentation.
- Robotics and sensor telemetry.
- Distributed systems development.
- Performance analysis.
- Spatial data exploration.
- Custom instrumentation and debugging.

These are examples of potential applications, not boundaries imposed by the platform.

## Technology

Green Eyes is built using:

- Python and Quart
- JavaScript
- Web Components
- Web Workers
- WebSockets
- D3.js
- esbuild

GE is designed to be self-hostable and has been deployed using containerized infrastructure on Google Cloud Run.

## Project Status

Green Eyes is currently in pre-alpha development.

Its core telemetry, expression evaluation, and visualization infrastructure is operational. However, APIs, protocols, internal architecture, and application behavior remain subject to substantial change.

The project is independently developed.

## Long-Term Vision

Green Eyes is intended to become a general-purpose introspection layer for software and technical systems.

A particularly important milestone is the ability to instrument Green Eyes itself: to use its own telemetry and visualization infrastructure to inspect its internal behavior, validate its algorithms, evaluate its performance, and guide its continued development.

Green Eyes is built for introspection.

Eventually, it will introspect itself.
