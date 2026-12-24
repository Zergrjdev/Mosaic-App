#include <QGuiApplication>
#include <QIcon>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickWindow>
#include <QSGRendererInterface>
#include <QtWebView/QtWebView>

#include "AssetServer.h"

int main(int argc, char *argv[])
{
    // Windows and Linux render pages with Qt WebEngine, which needs OpenGL.
    // (Android, iOS and macOS use the system web view and need nothing here.)
#if (defined(Q_OS_LINUX) && !defined(Q_OS_ANDROID)) || defined(Q_OS_WIN)
    QCoreApplication::setAttribute(Qt::AA_ShareOpenGLContexts);
    QQuickWindow::setGraphicsApi(QSGRendererInterface::OpenGLRhi);
#endif
#if defined(Q_OS_LINUX) && !defined(Q_OS_ANDROID)
    // Qt WebEngine's sandbox needs unprivileged user namespaces, which Ubuntu 23.10+ (and some other distros)
    // block, and an AppImage cannot ship a setuid helper. Without this the browser process dies and the
    // window stays white. Same for GPU drivers Chromium doesn't like. Set before anything starts the engine.
    // (To try hardware acceleration anyway: MOSAIC_GPU=1 ./Mosaic-linux-x86_64.AppImage)
    if (!qEnvironmentVariableIsSet("QTWEBENGINE_DISABLE_SANDBOX"))
        qputenv("QTWEBENGINE_DISABLE_SANDBOX", "1");
    QByteArray flags = qgetenv("QTWEBENGINE_CHROMIUM_FLAGS");
    if (!flags.contains("--no-sandbox"))
        flags += " --no-sandbox";
    if (!qEnvironmentVariableIsSet("MOSAIC_GPU") && !flags.contains("--disable-gpu"))
        flags += " --disable-gpu";
    qputenv("QTWEBENGINE_CHROMIUM_FLAGS", flags.trimmed());
#endif
    // Must run before the QGuiApplication is created.
    QtWebView::initialize();

    QGuiApplication app(argc, argv);
    QGuiApplication::setApplicationName("Mosaic");
    QGuiApplication::setOrganizationName("Mosaic");
    QGuiApplication::setApplicationVersion(APP_VERSION);
    QGuiApplication::setWindowIcon(QIcon(":/web/icon-512.png"));

    AssetServer server;
    if (!server.start()) {
        qCritical("Mosaic: could not start the local asset server.");
        return 1;
    }

    QQmlApplicationEngine engine;
    engine.rootContext()->setContextProperty("startUrl", server.url().resolved(QUrl(QStringLiteral("app.html"))));
    engine.rootContext()->setContextProperty("assets", &server);
    QObject::connect(&engine, &QQmlApplicationEngine::objectCreationFailed,
                     &app, [] { QCoreApplication::exit(-1); }, Qt::QueuedConnection);
    engine.load(QUrl(QStringLiteral("qrc:/qml/Main.qml")));

    return app.exec();
}
